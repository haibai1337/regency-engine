import * as THREE from 'three';
import { towerLiftWalls } from './adventure-door';
import { CAVE, PALACE_DOORS, TOWER_DOORS, TOWER_LIFTS } from '../import-tools/adventure';
import { meleeTarget, towerInventory, towerName, expeditionItems } from '../core/adventure-malentor';
import { AdventureCamera } from './adventure-camera';
import { adventureKey, adventureKeys as keys, adventureMovement } from './adventure-keys';
import { createDungeonWorld, createDungeon, issueDungeon, stepDungeon, exportDungeon, replayDungeon, dungeonResult,
  dungeonNearby, dungeonTarget, dungeonInventory, DUNGEON_ITEMS, type DungeonWorld, type DungeonState } from '../core/adventure-dungeon';
import { loadAdventureArt, type AdventureArt } from './battlefield-art';
import { createBattlefieldGeometry } from './battlefield-geometry';
import { malentorBoundaryWalls, createAdventureDoor } from './adventure-door';
import { MALENTOR_LIMITS } from '../import-tools/adventure';
import {
  billboardBatch,
  originalPanorama,
  sceneIllumination,
  percentiles,
  type SceneFigure,
} from './scene-presentation';
import { spriteView } from '../import-tools/sprite-pixels';
import { type PartyCommand } from '../core/adventure-party-command';
import { avatarNumber } from '../core/adventure-participant-state';
import { heroArmor } from '../core/adventure-party';
import { characterManifest,type CharacterPack } from '../import-tools/character-animation-types';
import { characterFamily,originalCharacterFrames,verified,characterPose } from './character-animation';
import { MovementClock } from '../core/tactical-movement';
import {
  createPersonalWorld,
  createPersonalEncounter,
  issuePersonal,
  stepPersonal,
  exportPersonal,
  replayPersonal,
  personalResult,
  personalCanStrike,
  type PersonalWorld,
  type PersonalState,
} from '../core/adventure-encounter';
import type { AdventureParticipant } from '../core/adventure-participant';
import type { AdmissionHPPolicy } from '../core/adventure-participant-state';
import { createPalaceWorld, createMalentorWorld, createVisitEntrance as createEntrance, exportVisitEntrance as exportEntrance,
  replayVisitEntrance as replayEntrance, visitEntranceResult as entranceResult,
  MALENTOR_PRESENTED_SECTORS, type VisitEntranceState as EntranceState } from '../core/adventure-entrance';
import {
  createAdventureWorld,
  createAdventure,
  issueAdventure,
  stepAdventure,
  exportAdventure,
  replayAdventure,
  adventureResult,
  adventureTarget,
  adventureLineClear,
  towerNearby,
  idleAdventureInput,
  sectorAt,
  OBSERVER,
  type AdventureWorld,
  type AdventureState,
} from '../core/adventure-exploration';

/** Presentation over a separate headless exploration contract. No campaign access. */
export class AdventureView {
  private renderer: THREE.WebGLRenderer;
  private backend: string;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(72, 1, 1, 20000);
  private cameraControl = new AdventureCamera();
  private cameraObstacles: THREE.Object3D[] = [];
  private playerBatch?: ReturnType<typeof billboardBatch>;
  private playerOffsets = new Map<string, number>();
  private bodies:{batch:ReturnType<typeof billboardBatch>;clips:Record<string,{id:string;frames:number;frameMs:number}>;offsets:Map<string,number>}[]=[];
  private get team(){return this.dungeon?.team??this.state?.team}
  private aiming?: {kind:'attack'|'move';slots:number[];followersOf?:number}
    | {kind:'activate';id:number} | {kind:'cast';id:number;caster?:number};
  aim(order:NonNullable<AdventureView['aiming']>){
    this.aiming=order;this.renderer.domElement.focus();this.changed(this.metrics());
  }
  cancelAim(){
    if(!this.aiming)return;
    this.aiming=undefined;
    this.changed(this.metrics());
  }
  focusScene(){
    this.renderer.domElement.focus({preventScroll:true});
  }
  direct(command:PartyCommand){
    this.aiming=undefined;
    if(command.kind==='control')this.release();
    this.command(command);
    this.focusScene();
  }
  private async loadParty(art:AdventureArt){
    if(!this.team)return;
    const base='/original/character-animation/',signal=this.abort.signal;
    const pack:CharacterPack=JSON.parse(new TextDecoder().decode(await verified(base,{file:'manifest.json',sha256:characterManifest},signal)));
    for(const member of this.team.members){
      const p=member.sheet, family=pack.families[characterFamily(pack,{id:p.id,avatarId:avatarNumber(p)})]!;
      if(pack.people[p.id]!.sha256!==p.avatarHash)throw Error('Adventure AVA mismatch for '+p.name);
      const data=await verified(base,family,signal), images=[];
      const clips:Record<string,{id:string;frames:number;frameMs:number}>={}, offsets=new Map<string,number>();
      for(const [key,clip] of Object.entries(family.clips)){
        if(!'SWMCADFXZ'.includes(key[0]!))continue;
        // Keep the approved high-resolution tutorial poses for their actual owner.
        const existing=art.pack.playerVisual?.character===p.id?art.pack.playerVisual.resources.find(id=>id.slice(-6,-4)===key):undefined;
        const sequence=existing&&art.sequences.get(existing);
        const id=existing||clip.id;
        const frames=sequence?sequence.frames:originalCharacterFrames(family,key,data,art.palette);
        if(existing)this.playerOffsets.set(id,images.length);
        offsets.set(id,images.length);
        clips[key]={id,frames:frames.length,frameMs:sequence?sequence.frameMs:clip.frameMs};
        images.push(...frames);
      }
      const batch=billboardBatch(images,1,this.renderer.capabilities.maxTextureSize,true);
      this.bodies.push({batch,clips,offsets});
      this.playerBatch??=batch;
      this.scene.add(batch.mesh);
    }
  }
  private playerPresentation?: { sequence: string; frame: number; view: string; mirror: boolean; visible: boolean };
  private art?: AdventureArt;
  private world?: AdventureWorld;
  private personalWorld?: PersonalWorld;
  private personal?: PersonalState;
  private dungeonWorld?: DungeonWorld;
  private dungeon?: DungeonState;
  private doors: { sector: number; door: ReturnType<typeof createAdventureDoor> }[] = [];
  private illumination?: ReturnType<typeof sceneIllumination>;
  private lift?: ReturnType<typeof towerLiftWalls>;
  private guardAnimationKey = '';
  private guardAnimationStart = 0;
  private guardPresentation?: {
    action: string;
    sequence: string;
    view: string;
    mirror: boolean;
    frame: number;
    frameMs: number;
    elapsedMs: number;
    scale: number;
    pivot: number;
    facing: number;
    bearing: number;
  };
  private state?: AdventureState<AdventureState['descriptor'] | EntranceState['descriptor']>;
  private terrain?: ReturnType<typeof createBattlefieldGeometry>;
  private batch?: ReturnType<typeof billboardBatch>;
  private offsets = new Map<string, number>();
  private retainedDecodedBytes = 0;
  private abort = new AbortController();
  private observer: ResizeObserver;
  private frame = 0;
  private disposed = false;
  private clock = new MovementClock();
  private keys = new Set<string>();
  private dragging = false;
  private paused = false;
  private dirty = true;
  private lastPresented = 0;
  private last = 0;
  private animationMs = 0;
  private finalPoseMs = 0;
  private lastUi = 0;
  private started = performance.now();
  private firstFrameMs = 0;
  private frameTimes: number[] = [];
  private cpuTimes: number[] = [];
  private simulationTimes: number[] = [];
  private inputTimes: number[] = [];
  private pendingInput?: number;
  private frames = 0;
  private selection?: { id: string; label: string; source: string };
  private feedback?: string;
  constructor(
    private host: HTMLElement,
    private changed: (metrics: ReturnType<AdventureView['metrics']>) => void,
    private failed: (error: string) => void,
    private encounterOptions?: {
      participant: AdventureParticipant;
      hpStart: 'campaign-current' | 'review-maximum';
    },
    private selected: AdventureArt['pack']['sceneId'] = 'TUTOR',
    private entranceParticipant?: AdventureParticipant,
    private entranceHPPolicy?: AdmissionHPPolicy,
    private tutorial = false,
  ) {
    if (selected !== 'TUTOR' && encounterOptions) throw Error('Normal entrance has no personal combat authority');
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    const context = this.renderer.getContext(), extension = context.getExtension('WEBGL_debug_renderer_info');
    // Invariant for this viewer/context. Re-querying in every UI metrics update can synchronize the driver.
    this.backend = extension ? String(context.getParameter(extension.UNMASKED_RENDERER_WEBGL)) : 'WebGL2';
    const canvas = this.renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', selected === 'TUTOR' ? 'Original Ruidewash Keep first-person view' : selected === 'NOWEL_KW' ? 'Original Rose Palace first-person view' : 'Original Malentor’s Tower first-person view');
    canvas.addEventListener('keydown', this.keyDown);
    canvas.addEventListener('keyup', this.keyUp);
    canvas.addEventListener('pointerdown', this.pointerDown);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    canvas.addEventListener('contextmenu', this.contextMenu);
    canvas.addEventListener('webglcontextlost', this.contextLost);
    canvas.addEventListener('blur', this.release);
    window.addEventListener('pointermove', this.pointerMove);
    window.addEventListener('pointerup', this.pointerUp);
    window.addEventListener('blur', this.release);
    document.addEventListener('visibilitychange', this.visibility);
    host.append(canvas);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
    void this.load();
  }
  private resize = () => {
    this.dirty = true;
    const w = Math.max(1, this.host.clientWidth),
      h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };
  private async load() {
    try {
      const art = await loadAdventureArt(this.abort.signal, !!this.encounterOptions || this.tutorial, this.selected, this.tutorial);
      if (this.disposed) return;
      this.world = this.selected === 'TUTOR' ? createAdventureWorld(art) : this.selected === 'NOWEL_KW' ? createPalaceWorld(art) : createMalentorWorld(art, !!this.entranceParticipant);
      if (this.world.tower) {
        art.wad = this.world.wad;
        art.cells = this.world.cells;
      }
      this.art = art;
      this.state = this.selected === 'TUTOR' ? createAdventure(this.world) : createEntrance(this.world, this.entranceParticipant, this.entranceHPPolicy);
      if (this.encounterOptions) {
        this.personalWorld = createPersonalWorld(art);
        this.world = this.personalWorld.exploration;
        this.personal = createPersonalEncounter(
          this.personalWorld,
          this.encounterOptions.participant,
          this.encounterOptions.hpStart,
        );
        this.state = this.personal.exploration;
      }
      if (this.tutorial) {
        this.dungeonWorld = createDungeonWorld(art);
        this.world = this.dungeonWorld.exploration;
        if (!this.entranceParticipant || this.entranceParticipant.version !== 3) throw Error('The tutorial requires its admitted ruler.');
        this.dungeon = createDungeon(this.dungeonWorld, this.entranceParticipant, this.entranceHPPolicy!);
        this.state = this.dungeon.exploration;
      }
      // Original inset ceiling beams / solid column caps in the same guard room.
      // Presentation includes them without expanding the observer's walking contract.
      const presentedSectors = this.world.tower ? this.world.qualifiedSectors : this.selected === 'DOOM_MW' ? MALENTOR_PRESENTED_SECTORS : [
        ...this.world.qualifiedSectors,
        55,
        56,
        66,
        67,
        68,
        69,
        70,
        71,
        72,
        73,
      ];
      const doorSectors = this.world.palace ? PALACE_DOORS : this.dungeonWorld?.doors.map(d => d.sector) ??
        (this.world.walkover ? [this.world.door.sector, this.world.walkover.linkedSector, ...(this.world.tower ? TOWER_DOORS : [])] : [this.world.door.sector]);
      // The shared scene geometry owns original material/texture caching.
      const wad = this.selected === 'DOOM_MW' && !this.world.tower
        ? malentorBoundaryWalls(art.wad, presentedSectors, MALENTOR_LIMITS)
        : art.wad;
      this.terrain = createBattlefieldGeometry({ wad, images: art.images }, {
        cells: this.world.regions ? undefined : art.cells.filter((c) => presentedSectors.includes(c.sector)),
        sectors: presentedSectors,
        skipCeilings: doorSectors,
        movingFloors: this.world.tower && !this.world.palace ? [...TOWER_LIFTS, 226] : undefined,
        skipLines: art.wad.lines
          .filter((l) => [l.front, l.back].some((i) => doorSectors.includes(art.wad.sides[i]?.sector ?? -1)))
          .map((l) => l.id),
        nativePegging: true,
        touchingRings: this.tutorial || this.world.tower,
      });
      this.scene.add(this.terrain.group);
      if (this.world.tower && !this.world.palace) {
        this.lift = towerLiftWalls(art,[...TOWER_LIFTS,226],this.terrain.texture);
        this.scene.add(this.lift.group);
      }
      this.doors = doorSectors.map(sector => {
        const door = createAdventureDoor(art, sector, this.terrain!.texture);
        this.scene.add(door.group);
        return { sector, door };
      });
      this.cameraObstacles = [this.terrain.group, ...this.doors.map(d => d.door.group)];
      if (this.dungeon) this.illumination = sceneIllumination(this.cameraObstacles);
      await this.loadParty(art);
      if(this.disposed)return;
      // Adventure packs select shared BACK05 fillers; their BACK01 horizon panels
      // do not select the per-environment filler names used by battlefield packs.
      this.scene.background = originalPanorama(art, { upper: 'BACK05Z', lower: 'BACK05X' });
      const things = art.wad.things.filter(t =>
        t.type !== 1 && this.world!.qualifiedSectors.includes(sectorAt(this.world!, t) ?? -1));
      const usedSprites = new Set<string>();
      if (this.world.tower) {
        for (const id of art.sequences.keys()) if (id.startsWith('HIGHRES/')) usedSprites.add(id);
      }
      for (const thing of things) {
        const views = art.pack.animations[thing.type];
        if (views) Object.values(views).forEach(id => usedSprites.add(id));
        else usedSprites.add(art.pack.scenery[thing.type]!);
      }
      if ((this.encounterOptions || this.tutorial) && art.pack.encounter) {
        Object.values(art.pack.encounter.attack).forEach(id => usedSprites.add(id));
        usedSprites.add(art.pack.encounter.expire);
        usedSprites.add(art.pack.encounter.dead);
      }
      // Keep every recovered file/catalog entry. Retain only sprites in this source-qualified slice.
      for (const id of art.images.keys())
        if (id.startsWith('THINGPCX/') && !usedSprites.has(id)) art.images.delete(id);
      for (const id of art.sequences.keys())
        if (!usedSprites.has(id) && !this.playerOffsets.has(id)) art.sequences.delete(id);
      this.retainedDecodedBytes = [...art.images.values()].reduce((n, im) => n + im.rgba.byteLength, 0) +
        [...art.sequences.values()].reduce((n, seq) => n + seq.frames.reduce((n, im) => n + im.rgba.byteLength, 0), 0);
      const images = [];
      for (const [id, image] of art.images)
        if (id.startsWith('THINGPCX/')) {
          this.offsets.set(id, images.length);
          images.push(image);
        }
      for (const [id, sequence] of art.sequences) {
        if (this.playerOffsets.has(id)) continue;
        this.offsets.set(id, images.length);
        images.push(...sequence.frames);
      }
      this.batch = billboardBatch(
        images,
        art.wad.things.length,
        this.renderer.capabilities.maxTextureSize,
      );
      this.batch.figures = things
        .map((t) => ({
          id: `${this.selected}/THINGS/${t.id}`,
          label:
            (this.world?.tower ? expeditionItems(this.world)[t.type] ?? towerName(t.type) : undefined) ??
            (this.tutorial ? DUNGEON_ITEMS[t.type] : undefined) ?? art.pack.scenery[t.type]?.split('/')[1]?.replace('.PCX', '') ??
            (t.type === 124 ? 'Goblin guard' : [173, 227].includes(t.type) ? 'Torch' : 'Fire'),
          source: `WADS/${this.selected === 'DOOM_MW' && this.world?.tower && t.id >= CAVE.thing ? 'DOOM2MW' : this.selected}.WAD @ ${t.offset} · native type ${t.type} · flags ${t.flags}`,
          x: t.x,
          y: t.y,
          facing: (t.angle * Math.PI) / 180,
          nativeType: t.type,
          phase: 0,
          kind: t.type,
          ground: this.terrain!.floorAt(t.x, t.y),
        }));
      this.batch.mesh.count = this.batch.figures.length;
      this.scene.add(this.batch.mesh);
      this.cameraPose();
      if (!this.paused && document.activeElement === document.body)
        this.renderer.domElement.focus({ preventScroll: true });
      this.changed(this.metrics());
    } catch (error) {
      if (!this.disposed) this.failed(String(error));
    }
  }
  command(input: unknown) {
    this.dirty = true;
    if (!this.state || !this.world)
      return { ok: false as const, reason: 'Original scene is still loading.' };
    if (
      (this.personal || this.dungeon || this.state.tower) &&
      this.paused &&
      input &&
      typeof input === 'object' &&
      'kind' in input &&
      !['input', 'look', 'vertical', 'crouch', 'finish', 'retreat'].includes(String(input.kind))
    ) {
      this.feedback = 'Resume exploration before using personal actions.';
      this.changed(this.metrics());
      return { ok: false as const, reason: this.feedback };
    }
    const issued =
      this.dungeon && this.dungeonWorld ? issueDungeon(this.dungeon, this.dungeonWorld, input) : this.personal && this.personalWorld
        ? issuePersonal(this.personal, this.personalWorld, input)
        : issueAdventure(this.state, this.world, input);
    if ('taken' in issued.state) {
      this.dungeon = issued.state; this.state = issued.state.exploration;
    } else if ('exploration' in issued.state) {
      this.personal = issued.state;
      this.state = issued.state.exploration;
    } else this.state = issued.state;
    this.pendingInput = performance.now();
    this.feedback = issued.result.ok ? undefined : issued.result.reason;
    this.changed(this.metrics());
    return issued.result;
  }
  input(held: AdventureState['held']) {
    if (this.state && JSON.stringify(this.state.held) !== JSON.stringify(held))
      this.command({ kind: 'input', held });
  }
  setPaused(paused: boolean) {
    this.release();
    this.paused = paused;
    if(paused)this.aiming=undefined;
    if (!paused) this.renderer.domElement.focus({ preventScroll: true });
    this.dirty = true;
    this.last = 0;
    this.changed(this.metrics());
  }
  setCameraMode(mode: 'first-person' | 'third-person') {
    if (!this.playerBatch) return;
    this.dragging = false;
    this.cameraControl.mode = mode;
    this.renderer.domElement.setAttribute('aria-label', `Original ${this.tutorial?'Ruidewash Keep':this.selected==='NOWEL_KW'?'Rose Palace':'Malentor’s Tower'} ${mode} view`);
    this.dirty = true;
    this.cameraPose();
    this.changed(this.metrics());
  }
  recenterCamera() {
    this.cameraControl.recenter();
    this.dirty = true;
    this.cameraPose();
    this.changed(this.metrics());
  }
  reset() {
    if (!this.world) return;
    this.state = this.selected === 'TUTOR' ? createAdventure(this.world) : createEntrance(this.world, this.entranceParticipant, this.entranceHPPolicy);
    if (this.personalWorld && this.encounterOptions) {
      this.personal = createPersonalEncounter(
        this.personalWorld,
        this.encounterOptions.participant,
        this.encounterOptions.hpStart,
      );
      this.state = this.personal.exploration;
    }
    this.feedback = undefined;
    this.clock = new MovementClock();
    this.keys.clear();
    this.animationMs = 0;
    this.guardAnimationKey = '';
    this.paused = false;
    this.cameraPose();
    this.changed(this.metrics());
  }
  questItemArt() {
    const art = this.art;
    if (!art) return;
    const id = art.pack.scenery[art.scene.questType];
    return id ? art.images.get(id) : undefined;
  }
  replay() {
    return this.dungeon ? exportDungeon(this.dungeon) : this.personal
      ? exportPersonal(this.personal)
      : this.state
        ? this.selected === 'TUTOR' ? exportAdventure(this.state as AdventureState) : exportEntrance(this.state as EntranceState)
        : undefined;
  }
  result() {
    return this.dungeon ? dungeonResult(this.dungeon) : this.personal
      ? personalResult(this.personal)
      : this.state
        ? this.selected === 'TUTOR' ? adventureResult(this.state as AdventureState) : entranceResult(this.state as EntranceState)
        : undefined;
  }
  snapshot() {
    return this.state ? structuredClone(this.state) : undefined;
  }
  personalSnapshot() {
    return this.personal ? structuredClone(this.personal) : undefined;
  }
  personalWorldSnapshot() {
    return this.personalWorld ? structuredClone(this.personalWorld) : undefined;
  }
  /** Development review clock: executes legal ticks, never changes a pose or result directly. */
  advanceTutorialForReview(ticks: number, input?: unknown) {
    if (!import.meta.env.DEV || !this.paused || !this.dungeon || !this.dungeonWorld || !Number.isInteger(ticks) || ticks < 0 || ticks > 72000)
      throw Error('A paused development tutorial is required.');
    for(let i=0;i<ticks;i++) {
      const next=stepDungeon(this.dungeon,this.dungeonWorld);
      if(next===this.dungeon)throw Error('Tutorial already ended.');
      this.dungeon=next;
    }
    if(input !== undefined) {
      const issued=issueDungeon(this.dungeon,this.dungeonWorld,input);
      if(!issued.result.ok)throw Error(issued.result.reason);
      this.dungeon=issued.state;
    }
    this.state=this.dungeon.exploration;this.cameraPose();this.changed(this.metrics());
    this.dirty = true;
  }
  restore(input: unknown) {
    if (!this.world) throw Error('Original scene is not ready.');
    if (this.dungeonWorld && this.entranceParticipant?.version === 3) {
      this.dungeon = replayDungeon(input, this.dungeonWorld, this.entranceParticipant, this.entranceHPPolicy!);
      this.state = this.dungeon.exploration;
    } else if (this.personalWorld && this.encounterOptions) {
      this.personal = replayPersonal(input, this.personalWorld, this.encounterOptions.participant);
      this.state = this.personal.exploration;
    } else this.state = this.selected === 'TUTOR' ? replayAdventure(input, this.world) : replayEntrance(input, this.world, this.entranceParticipant, this.entranceHPPolicy);
    this.feedback = undefined;
    this.clock = new MovementClock();
    this.keys.clear();
    this.paused = true;
    this.dirty = true;
    this.guardAnimationKey = '';
    this.animationMs = 0;
    this.cameraPose();
    this.changed(this.metrics());
  }
  resetProfile() {
    this.frameTimes = [];
    this.cpuTimes = [];
    this.simulationTimes = [];
    this.inputTimes = [];
    this.frames = 0;
    this.pendingInput = undefined;
    this.last = 0;
  }
  private pickups() {
    const state = this.state, world = this.world;
    if (!world || !state || state.phase !== 'exploring') return { nearby: [], target: undefined };
    const items = this.dungeon && this.dungeonWorld
      ? dungeonNearby(this.dungeon, this.dungeonWorld) : towerNearby(world, state);
    const names = state.tower ? expeditionItems(world) : DUNGEON_ITEMS;
    const p = state.position, angle = p.yaw * Math.PI / 1800;
    // Prefer what the player faces on a crowded shelf. Clicking can still pick
    // any individual object within the same simulation-validated reach.
    const nearby = items.map(t => {
      const dx = t.x - p.x, dy = t.y - p.y, distance = Math.hypot(dx, dy);
      const ahead = dx * Math.cos(angle) + dy * Math.sin(angle);
      const offset = Math.abs(dx * Math.sin(angle) - dy * Math.cos(angle));
      return { id: t.id, name: names[t.type]!, facing: distance <= 20 || ahead >= distance * 0.68,
        score: distance + 2 * offset };
    }).sort((a, b) => a.score - b.score || a.id - b.id);
    return { nearby, target: nearby.find(item => item.facing) };
  }
  private facingOpponent() {
    if (this.dungeon && this.dungeonWorld) return !!dungeonTarget(this.dungeon, this.dungeonWorld);
    if (this.personal && this.personalWorld) return personalCanStrike(this.personal, this.personalWorld);
    return !!(this.state?.tower && this.world && meleeTarget(this.world, this.state, adventureLineClear));
  }
  interact() {
    // Keep a swing during weapon recovery from operating a door or taking loot.
    if (this.facingOpponent()) return this.command({ kind: 'attack' });
    const item = this.pickups().target;
    return this.command(item ? { kind: 'take', thing: item.id } : { kind: 'use' });
  }
  private keyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = adventureKey(e.key);
    if (this.team && (key === keys.camera || key === keys.centre)) {
      e.preventDefault();
      if (!e.repeat) {
        if (key === keys.camera) this.setCameraMode(this.cameraControl.mode === 'first-person' ? 'third-person' : 'first-person');
        else this.recenterCamera();
      }
      return;
    }
    if (this.paused) return;
    if(this.team){
      const index=keys.party.findIndex(k=>k===key);
      if(key==='Escape'&&this.aiming){e.stopPropagation();e.preventDefault();this.aiming=undefined;this.changed(this.metrics());return}
      if(index>=0 || key===keys.regroup){
        e.preventDefault();
        if(!e.repeat){
          this.release();
          if(index>=0)this.direct({kind:'control',slot:index});
          else{
            const slots=this.team.members.flatMap((m,i)=>m.hp&&i!==this.team!.active?[i]:[]);
            if(slots.length)this.direct({kind:'order',slots,order:{mode:'regroup'}});
          }
        }
        return;
      }
    }
    if (adventureMovement.has(key)) {
      e.preventDefault();
      if (!e.repeat) {
        this.keys.add(key);
        this.keyboardInput();
      }
      return;
    }
    if (key === keys.jump || key === keys.crouch) {
      e.preventDefault();
      if (e.repeat) return;
      if (this.dungeon?.flightTicks) {
        this.keys.add(key);
        this.command({ kind: 'vertical', direction: key === keys.jump ? 1 : -1 });
      } else if (this.dungeon || this.state?.tower) {
        this.command(key === keys.jump ? { kind: 'jump' } : { kind: 'crouch', held: true });
      } else {
        this.feedback = 'Choose a playable checkpoint in Adventures to jump or crouch.';
        this.changed(this.metrics());
      }
      return;
    }
    if (key === keys.use) {
      e.preventDefault();
      if (!e.repeat) this.interact();
    } else if ((this.personal || this.dungeon || this.state?.tower) &&
      (key === keys.defend || key === keys.retreat)) {
      e.preventDefault();
      if (!e.repeat)
        this.command({ kind: key === keys.defend ? 'defend' : 'retreat' });
    }
  };
  private keyUp = (e: KeyboardEvent) => {
    if (this.paused) return;
    const key = adventureKey(e.key);
    const held = this.keys.delete(key);
    if (held && adventureMovement.has(key)) this.keyboardInput();
    if (held && this.dungeon?.vertical && (key === keys.jump || key === keys.crouch)) {
      const direction = this.keys.has(keys.jump) ? 1 : this.keys.has(keys.crouch) ? -1 : 0;
      if (direction !== this.dungeon.vertical) this.command({ kind: 'vertical', direction });
    }
    if (key === keys.crouch) this.releaseCrouch();
  };
  private keyboardInput() {
    const on = (...buttons: string[]) => (buttons.some((k) => this.keys.has(k)) ? 1 : 0);
    this.input({
      forward: (on('ArrowUp', keys.forward) - on('ArrowDown', keys.back)) as -1 | 0 | 1,
      strafe: (on('Delete', keys.right) - on('Insert', keys.left)) as -1 | 0 | 1,
      turn: (on('ArrowLeft') - on('ArrowRight')) as -1 | 0 | 1,
      pitch: (on('PageUp') - on('PageDown')) as -1 | 0 | 1,
      run: this.keys.has(keys.run),
    });
  }
  // Orbit is free while stationary. Commit the new facing through the ordinary
  // replayable look command only when moving, at most once per simulation tick.
  private steerFromCamera() {
    const camera=this.cameraControl, state=this.state;
    if(!state || camera.mode!=='third-person' || (!state.held.forward && !state.held.strafe))return;
    const turn=Math.round(camera.orbit*1800/Math.PI);
    if(!turn)return;
    const yaw=(state.position.yaw+turn+3600)%3600;
    if(this.command({kind:'look',yaw,pitch:state.position.pitch}).ok)camera.orbit=0;
  }
  private releaseCrouch() {
    if (this.state?.phase === 'exploring' && (this.dungeon?.crouching || this.state.tower?.crouchHeld))
      this.command({ kind: 'crouch', held: false });
  }
  private release = () => {
    this.keys.clear();
    this.dragging = false;
    this.input(idleAdventureInput());
    if (this.dungeon?.vertical) this.command({kind:'vertical',direction:0});
    this.releaseCrouch();
  };
  private visibility = () => {
    if (document.hidden) {
      this.release();
      this.last = 0;
    }
  };
  private contextMenu = (e: Event) => e.preventDefault();
  private contextLost = (e: Event) => {
    e.preventDefault();
    this.paused = true;
    this.release();
    this.failed(
      'WebGL context lost. Export the review or return safely; the campaign is unchanged.',
    );
  };
  private pointerDown = (e: PointerEvent) => {
    this.renderer.domElement.focus();
    if (e.button === 2) {
      this.dragging = true;
      e.preventDefault();
    } else if (e.button === 0) this.pick(e);
  };
  private pointerMove = (e: PointerEvent) => {
    if (!this.dragging || !this.state) return;
    if (this.cameraControl.mode === 'third-person') {
      this.cameraControl.rotate(e.movementX, e.movementY);
      this.dirty = true;
      return;
    }
    const yaw = (((this.state.position.yaw - Math.round(e.movementX * 2)) % 3600) + 3600) % 3600;
    const pitch = Math.max(
      -700,
      Math.min(700, this.state.position.pitch - Math.round(e.movementY * 2)),
    );
    this.command({ kind: 'look', yaw, pitch });
  };
  private pointerUp = () => {
    this.dragging = false;
  };
  private wheel = (e: WheelEvent) => {
    if (this.cameraControl.mode !== 'third-person') return;
    e.preventDefault();
    this.cameraControl.zoom(e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.host.clientHeight : 1));
    this.dirty = true;
  };
  private pick(e: PointerEvent) {
    if (!this.batch) return;
    const rect = this.renderer.domElement.getBoundingClientRect(),
      ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        (-(e.clientY - rect.top) / rect.height) * 2 + 1,
      ),
      this.camera,
    );
    const surface=ray.intersectObjects(this.cameraObstacles,true)[0];
    const wall=surface?.distance??Infinity;
    const aim=this.aiming;
    if(aim?.kind==='move'){
      if(surface&&Math.abs(surface.face?.normal.y??0)>.6)this.direct({kind:'order',slots:aim.slots,order:{mode:'move',to:{x:surface.point.x,y:-surface.point.z}}});
      else {this.feedback='Click a visible floor.';this.changed(this.metrics())}
      return;
    }
    for (const hit of ray.intersectObject(this.batch.mesh)) {
      if (hit.instanceId === undefined || !hit.uv || hit.distance > wall) continue;
      const f = this.batch.current[hit.instanceId];
      if (!f) continue;
      const x = Math.max(0, Math.min(f.image.width - 1, Math.floor(hit.uv.x * f.image.width))),
        y = Math.max(0, Math.min(f.image.height - 1, Math.floor((1 - hit.uv.y) * f.image.height)));
      if (!f.image.rgba[(y * f.image.width + x) * 4 + 3]) continue;
      const figure = this.batch.figures[hit.instanceId]!;
      this.selection = { id: figure.id, label: figure.label, source: figure.source };
      this.dirty = true;
      if(aim){
        const target=Number(figure.id.split('/').at(-1));
        if(aim.kind==='attack'){
          const team=this.team;
          const slots=aim.followersOf===undefined?aim.slots:aim.slots.filter(i=>
            team && team.active===aim.followersOf && team.members[i]?.hp && team.members[i]!.order.mode==='follow');
          if(!slots.length){this.cancelAim();return}
          this.direct({kind:'order',slots,order:{mode:'attack',target}});
        }
        else if(aim.kind==='cast')this.direct({kind:'cast',spell:aim.id,target,...(aim.caster!==undefined?{caster:aim.caster}:{})});
        else if(aim.kind==='activate')this.direct({kind:'activate',thing:aim.id,target});
        return;
      }
      if ((this.dungeon && DUNGEON_ITEMS[figure.nativeType!]) || (this.state?.tower && this.world && expeditionItems(this.world)[figure.nativeType!]))
        this.command({ kind: 'take', thing: Number(figure.id.split('/').at(-1)) });
      break;
    }
    this.pendingInput = performance.now();
    this.changed(this.metrics());
  }
  private cameraPose() {
    if (!this.state) return;
    const eye = this.dungeon?.crouching || this.state.tower?.crouching ? 28 : OBSERVER.eye;
    this.cameraControl.pose(this.camera, this.state.position, eye, this.cameraObstacles,this.team?.members[this.team.active]?.sheet.id);
  }
  private presentPlayer() {
    const team=this.team;
    if(!team||!this.state)return;
    this.bodies.forEach(({batch,clips,offsets},i)=>{
      const h=team.members[i]!,p=h.position, facing=p.yaw*Math.PI/1800;
      const elapsed=Math.max(0,this.state!.tick-h.since)*50+(h.action==='X'?this.finalPoseMs:0);
      const pose=characterPose(clips,h.action==='C'&&!clips.C0?'S':h.action,h.action==='C'?Infinity:elapsed,
        Math.atan2(-this.camera.position.z-p.y,this.camera.position.x-p.x),facing);
      const id=clips[pose.key]!.id, active=i===team.active;
      const center=team.members[team.active]!.position;
      const cx=this.camera.position.x,cy=-this.camera.position.z;
      const vx=center.x-cx,vy=center.y-cy;
      const depth=((p.x-cx)*vx+(p.y-cy)*vy)/Math.max(1,vx*vx+vy*vy);
      const obstruction=depth>=0&&depth<1&&Math.hypot(p.x-cx-depth*vx,p.y-cy-depth*vy)<32;
      const visible=active?this.cameraControl.actualDistance>=48:
        !obstruction&&Math.hypot(cx-p.x,cy-p.y)>42;
      batch.mesh.visible=visible;
      if(visible){
        batch.set(0,offsets.get(id)!+pose.frame,{id:h.sheet.id,label:h.sheet.name,source:h.sheet.avatar,x:p.x,y:p.y,ground:p.floor,facing,phase:0,kind:100},this.camera,p.floor,pose.mirror);
        const light=this.world!.wad.sectors[p.sector]!.light;
        batch.mesh.material.color.setScalar(this.dungeon?.utility.lightTicks?1:Math.max(.45,light/255));
        batch.mesh.instanceMatrix.needsUpdate=batch.rect.needsUpdate=true;
      }
      if(active)this.playerPresentation={sequence:id,frame:pose.frame,view:pose.code,mirror:pose.mirror,visible};
    });
  }
  private tick = (now: number) => {
    if (this.disposed) return;
    // A paused saved expedition needs no continuous terrain/atlas uploads or
    // WebGL draws while its worker is validating/persisting a command.
    if (this.paused && !this.dirty) {
      this.last = 0;
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    // Full tutorial presentation is capped at 30 fps; the independent fixed
    // simulation clock still accounts for elapsed time. Entrance reviews retain
    // their existing presentation cadence.
    if (this.tutorial && !this.paused && now-this.lastPresented < 1000/30) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    this.lastPresented = now;
    const dt = this.last ? Math.max(0, now - this.last) : 0;
    this.last = now;
    if (dt && this.state) {
      this.frameTimes.push(dt);
      if (this.frameTimes.length > 1800) this.frameTimes.shift();
    }
    const begin = performance.now();
    if (this.state && this.world && this.art && this.batch) {
      this.clock.advance(
        document.hidden ? 0 : dt,
        1,
        !this.paused && !document.hidden && this.state.phase === 'exploring',
        () => {
          const begin = performance.now();
          this.steerFromCamera();
          if (this.dungeon && this.dungeonWorld) {
            this.dungeon = stepDungeon(this.dungeon, this.dungeonWorld); this.state = this.dungeon.exploration;
          } else if (this.personal && this.personalWorld) {
            this.personal = stepPersonal(this.personal, this.personalWorld);
            this.state = this.personal.exploration;
          } else this.state = stepAdventure(this.state!, this.world!);
          this.simulationTimes.push(performance.now() - begin);
          if (this.simulationTimes.length > 1800) this.simulationTimes.shift();
        },
      );
      if (!this.paused && !document.hidden) this.animationMs += Math.min(dt, 250);
      if (this.state.phase === 'exploring') this.finalPoseMs = 0;
      else if (!this.paused && !document.hidden) this.finalPoseMs += Math.min(dt, 250);
      for (const { sector, door } of this.doors)
        door.update(this.dungeon ? this.dungeon.doors[sector]!.height : this.state.tower?.doors[sector]?.height ?? this.state.door.height);
      if(this.lift && this.state.tower) {
        const floors=this.state.tower.floors;
        this.lift.update(floors);
        for (const floor of this.terrain!.floors) {
          const id = floor.userData.sector;
          if (TOWER_LIFTS.includes(id) || id === 226) {
            const base = this.world!.wad.sectors[id]!.floor;
            floor.position.y = (floors[id] ?? base) - base;
          }
        }
      }
      this.scene.updateMatrixWorld(true);
      this.cameraPose();
      this.presentPlayer();
      this.batch.figures.forEach((f: SceneFigure, i) => {
        let views = this.art!.pack.animations[f.nativeType!];
        let elapsed = this.animationMs,
          once = false;
        const guard = f.id === 'TUTOR/THINGS/0' && this.personal;
        const thing = Number(f.id.split('/').at(-1));
        const enemy = this.state!.tower?.foes.find(g=>g.thing===thing);
        if (enemy) {
          f.x = enemy.x;
          f.y = enemy.y;
          if (enemy.facing !== undefined) f.facing = enemy.facing;
          if (f.nativeType === 141 && !enemy.hanging) views = this.art!.pack.animations[138];
          if (enemy.action !== 'stand' && enemy.action !== 'drop') {
            const stem = views!['0']!.slice(0, -6);
            elapsed = (this.state!.tick - enemy.since) * 50;
            const fall = this.art!.sequences.get(stem + 'X0.FLC')!;
            const frame = enemy.action === 'move' ? 'M' : enemy.action === 'attack' ? 'A' : enemy.action === 'defend' ? 'D'
              : elapsed < fall.frameMs * fall.frames.length ? 'X' : 'Z';
            if (this.world!.palace && frame !== 'X' && frame !== 'Z') {
              const action = frame === 'M' ? 'W' : frame === 'A' && enemy.alternate ? 'F' : frame;
              views = Object.fromEntries(Object.keys(views!).map(v => [v, stem + action + v + '.FLC']));
            } else views = { '0': stem + frame + '0.FLC' };
            once = frame !== 'M';
          }
        }
        const dungeonGuard = this.dungeon?.guards.find(g => f.id === `TUTOR/THINGS/${g.thing}`);
        if (dungeonGuard && this.art!.pack.encounter) {
          const a = dungeonGuard.action;
          elapsed = (this.dungeon!.tick - dungeonGuard.actionTick) * 50;
          if (a === 'attack') views = this.art!.pack.encounter.attack;
          if (a === 'expire' || a === 'dead') views = { '0': a === 'expire' ? this.art!.pack.encounter.expire : this.art!.pack.encounter.dead };
          once = a !== 'stand';
          if (dungeonGuard.hp > 0) f.facing = Math.atan2(this.state!.position.y-f.y,this.state!.position.x-f.x);
        }
        if (guard && this.art!.pack.encounter) {
          const action = guard.guardAction,
            key = action + '/' + guard.guardActionTick;
          if (this.guardAnimationKey !== key) {
            this.guardAnimationKey = key;
            this.guardAnimationStart = this.animationMs;
          }
          elapsed = this.animationMs - this.guardAnimationStart;
          if (action === 'attack') views = this.art!.pack.encounter.attack;
          if (action === 'expire' || action === 'dead') {
            const expire = this.art!.pack.encounter.expire,
              seq = this.art!.sequences.get(expire)!;
            views = {
              '0':
                elapsed < seq.frameMs * seq.frames.length ? expire : this.art!.pack.encounter.dead,
            };
          }
          once = action !== 'stand';
          f.facing =
            guard.engaged && guard.guardHP > 0
              ? Math.atan2(this.state!.position.y - f.y, this.state!.position.x - f.x)
              : (this.art!.wad.things[0]!.angle * Math.PI) / 180;
        }
        // Sprite octants compare source-map XY angles. Billboard yaw separately uses Three X/-Y.
        const bearing = Math.atan2(-this.camera.position.z - f.y, this.camera.position.x - f.x);
        const direction = spriteView(bearing, f.facing),
          id = views
            ? (views[direction.code] ?? views['0']!)
            : this.art!.pack.scenery[f.nativeType!]!;
        const seq = this.art!.sequences.get(id),
          frame = seq
            ? once
              ? Math.min(seq.frames.length - 1, Math.floor(elapsed / seq.frameMs))
              : Math.floor(this.animationMs / seq.frameMs) % seq.frames.length
            : 0;
        const mirror = !!views && views[direction.code] !== undefined && direction.mirror;
        if (f.id === 'TUTOR/THINGS/0') {
          const image = seq?.frames[frame];
          this.guardPresentation = {
            action: guard ? guard.guardAction : 'stand', sequence: id,
            view: direction.code, mirror, frame, frameMs: seq?.frameMs ?? 0,
            elapsedMs: elapsed, scale: image?.scale ?? 0, pivot: image?.pivot ?? 0,
            facing: f.facing, bearing,
          };
        }
        let ground = f.ground;
        if (this.world!.palace && (enemy || f.nativeType === 153)) {
          const sector = this.world!.wad.sectors[sectorAt(this.world!, f)!]!;
          const image = this.art!.images.get(id);
          ground = image ? sector.ceiling - (image.baseline ?? image.height) * 5 / image.scale : sector.floor;
        }
        if (enemy?.hanging || enemy?.action === 'drop') {
          const image = seq!.frames[frame]!;
          const ceiling = this.world!.wad.sectors[sectorAt(this.world!, f)!]!.ceiling;
          const top = ceiling - (image.baseline ?? image.height) * 5 / image.scale;
          const descent = enemy.hanging ? 0 : (this.state!.tick - enemy.since) / 8;
          ground += Math.max(0, top - ground) * (1 - descent * descent);
        }
        this.batch!.set(
          i,
          this.offsets.get(id)! + frame,
          f,
          this.camera,
          this.dungeon?.taken.includes(thing) || this.state!.tower?.taken.includes(thing) ? -20000 : ground,
          mirror,
        );
      });
      this.batch.mesh.instanceMatrix.needsUpdate = true;
      this.batch.rect.needsUpdate = true;
      this.illumination?.set(!!this.dungeon?.utility.lightTicks);
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
      if (!this.firstFrameMs) this.firstFrameMs = performance.now() - this.started;
      this.cpuTimes.push(performance.now() - begin);
      if (this.cpuTimes.length > 1800) this.cpuTimes.shift();
      this.frames++;
      if (this.pendingInput !== undefined) {
        this.inputTimes.push(performance.now() - this.pendingInput);
        this.pendingInput = undefined;
      }
      if (now - this.lastUi > 500) {
        this.lastUi = now;
        this.changed(this.metrics());
      }
    }
    this.frame = requestAnimationFrame(this.tick);
  };
  metrics() {
    const textures = new Set<THREE.Texture>(),
      geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material])
          if (m instanceof THREE.MeshBasicMaterial && m.map) textures.add(m.map);
      }
    });
    if (this.scene.background instanceof THREE.Texture) textures.add(this.scene.background);
    const foe = this.state?.tower && this.world && meleeTarget(this.world,this.state,adventureLineClear);
    const goblin=this.dungeon&&this.dungeonWorld&&dungeonTarget(this.dungeon,this.dungeonWorld);
    const pickups = this.pickups(), team=this.team, hero=team?.members[team.active];
    const personalItems=hero?.items.filter(id=>!this.state?.tower?.healing?.used.includes(id))??[];
    return {
      party:team,aiming:this.aiming?.kind,armor:hero&&this.world?heroArmor(hero,this.world):undefined,
      pack:personalItems.map(thing=>{
        const type=this.world!.wad.things[thing]!.type;
        return {thing,type,name:(this.dungeon?DUNGEON_ITEMS:expeditionItems(this.world!))[type],equip:type>=350&&type<=353,charges:this.dungeon?undefined:team?.charges[thing]};
      }).filter(it=>it.equip||it.charges!==undefined||(team?.members.length??0)>1),
      pickup: (foe || (this.dungeon && this.facingOpponent())) ? undefined : pickups.target,
      towerItems: this.state?.tower && this.world
        ? { nearby: pickups.nearby, inventory: towerInventory(this.world, {...this.state.tower,taken:personalItems}) } : undefined,
      melee: foe ? { name:towerName(this.world!.wad.things[foe.thing]!.type), hp:foe.hp, max:foe.max } : goblin?{name:"Goblin Guard",hp:goblin.hp,max:goblin.maximumHP}:undefined,
      ready: !!this.state,
      disposed: this.disposed,
      paused: this.paused,
      state: this.state
        ? {
            tick: this.state.tick,
            position: { ...this.state.position },
            phase: this.state.phase,
            reason: this.state.reason,
            dialog: this.state.dialog,
            feedback: this.feedback ?? this.state.feedback,
            door: { ...this.state.door },
            ...(this.state.tower ? {tower:structuredClone(this.state.tower)} : {}),
            seen: [...this.state.seen],
          }
        : undefined,
      selection: this.selection,
      pairedDoors: this.world?.walkover && this.state
        ? this.state.door.height < this.state.door.goal ? 'opening'
          : this.state.door.height > this.state.door.goal ? 'closing'
            : this.state.door.height === this.world.door.open ? 'open' : 'closed'
        : undefined,
      dungeon: this.dungeon && this.dungeonWorld ? {
        hp:this.dungeon.hp, defending:this.dungeon.defending, objective:this.dungeon.objective, phase:this.dungeon.phase, reason:this.dungeon.reason,
        feedback:this.feedback ?? this.dungeon.feedback, guards:this.dungeon.guards.map(g=>({...g})),
        potions:this.dungeon.potions, flightTicks:this.dungeon.flightTicks, missiles:this.dungeon.missiles,
        fireRing:this.dungeon.fireRing, hasFireRing:personalItems.includes(5), crouching:this.dungeon.crouching,
        utility: { ...this.dungeon.utility }, inventory: dungeonInventory(this.dungeon, this.dungeonWorld),
        nearby:pickups.nearby,
        canAttack:!this.paused&&this.dungeon.phase==='exploring'&&this.dungeon.tick>=this.dungeon.nextAttack&&!!dungeonTarget(this.dungeon,this.dungeonWorld),
        canMissile:!this.paused&&this.dungeon.phase==='exploring'&&this.dungeon.missiles>0&&this.dungeon.tick>=this.dungeon.nextAttack&&!!dungeonTarget(this.dungeon,this.dungeonWorld,900),
      } : undefined,
      guardPresentation: this.guardPresentation ? { ...this.guardPresentation } : undefined,
      cameraMode: this.cameraControl.mode,
      cameraOrbit: { azimuth: this.cameraControl.orbit, elevation: this.cameraControl.elevation, distance: this.cameraControl.distance,
        actualDistance: this.cameraControl.actualDistance, available: !!this.playerBatch },
      playerPresentation: this.playerPresentation ? { ...this.playerPresentation } : undefined,
      target: this.world && this.state ? adventureTarget(this.world, this.state) : undefined,
      personal:
        this.personal && this.personalWorld
          ? {
              participant: this.personal.descriptor.participant,
              hpStart: this.personal.descriptor.hpStart,
              hp: this.personal.hp,
              guardHP: this.personal.guardHP,
              guardMaximumHP: this.personal.guardMaximumHP,
              engaged: this.personal.engaged,
              phase: this.personal.phase,
              reason: this.personal.reason,
              defending: this.personal.defending,
              feedback: this.feedback ?? this.personal.feedback,
              canAttack:
                !this.paused &&
                this.personal.phase === 'exploring' &&
                personalCanStrike(this.personal, this.personalWorld) &&
                this.personal.exploration.tick >= this.personal.nextAttack,
              recoveryTicks: Math.max(0, this.personal.nextAttack - this.personal.exploration.tick),
              events: this.personal.events.slice(-6),
            }
          : undefined,
      frameCount: this.frames,
      frameMs: percentiles(this.frameTimes),
      renderCpuMs: percentiles(this.cpuTimes),
      simulationCpuMs: percentiles(this.simulationTimes),
      simulationSamples: this.simulationTimes.length,
      inputMs: percentiles(this.inputTimes),
      inputSamples: this.inputTimes.length,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      textureBytesEstimate: [...textures].reduce((n, t) => {
        const im = t.image as { width?: number; height?: number } | undefined;
        return n + (im?.width ?? 0) * (im?.height ?? 0) * 4 * (t.generateMipmaps ? 4 / 3 : 1);
      }, 0),
      geometryBytes: [...geometries].reduce(
        (n, g) =>
          n +
          Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0) +
          (g.index?.array.byteLength ?? 0),
        0,
      ),
      decodedBytes: this.art?.decodedBytes ?? 0,
      retainedDecodedBytes: this.retainedDecodedBytes,
      retainedPixelBytes:
        this.retainedDecodedBytes + (this.batch?.sheet.bytes ?? 0) + this.bodies.reduce((n,b)=>n+b.batch.sheet.bytes,0) + 2560 * 512 * 4,
      sourceBytes: this.art?.sourceBytes ?? 0,
      loadMs: this.art?.loadMs ?? 0,
      decodeMs: this.art?.decodeMs ?? 0,
      firstFrameMs: this.firstFrameMs,
      backend: this.backend,
      viewport: [this.renderer.domElement.width, this.renderer.domElement.height],
      dpr: this.renderer.getPixelRatio(),
      resources:
        Object.keys(this.art?.pack.resources ?? {}).length -
        (!this.encounterOptions && !this.tutorial ? (this.art?.pack.encounter?.resources.length ?? 0) : 0) -
        (!this.tutorial ? (this.art?.pack.playerVisual?.resources.length ?? 0) : 0),
      figures: this.batch?.figures.length ?? 0,
      animations: this.art?.sequences.size ?? 0,
      animatedFrames: [...(this.art?.sequences.values() ?? [])].reduce(
        (n, s) => n + s.frames.length,
        0,
      ),
      camera: this.camera.position.toArray(),
      unsupported: this.tutorial
        ? [
            'One saved Liliene tutorial expedition. The campaign wrapper alone owns admission, action cost, remaining HP and completion return.',
            'Original rooms, two Goblin Guards, local inventory/key/items, timed striding/illumination, doors/switch, jump/crouch/flying, lava and the Regalia objective are active. No permanent item grant, XP, gold, exit healing, death or special victory.',
            'Stationary melee response, ascending combat, attack recovery, defend, jump/flight/hazard timing, illumination brightness and immediate necklace targeting are bounded HD policies. Wider parties, combat styles, pursuit, criticals, general spells and other item effects remain unsupported.',
            'Native camera, remaps, shading, original movement/door clock and scene audio are not retail-certified. Special 211 has no SCN dialogue mapping.',
          ]
        : this.entranceParticipant
        ? (this.art?.pack.unsupported ?? []).map(s =>
            s.startsWith('Malentor entrance inspection only:')
              ? 'The saved campaign owns the action, remaining HP and quest result. Combat uses a local clock and moving opponents. No permanent treasure or exit healing.'
              : s)
        : this.encounterOptions
        ? [
            'One character snapshot and one stationary guard. Reference HP starts at maximum; live HP start is explicit. No campaign return authority, XP, gold, items, health, death or victory changes.',
            'Basic source-mace strike, defend (+4 review AC) and end-by-retreat only. Range 100 map units and 60-tick recovery are HD review policies. No native AI navigation, criticals/iteratives, equipment magic or spell execution.',
            ...(this.art?.pack.unsupported ?? []).filter(
              (s) =>
                !s.startsWith('Exploration observer') && !s.startsWith('The first combat dialogue'),
            ),
          ]
        : (this.art?.pack.unsupported ?? []),
      dialogs: this.art?.pack.dialogs ?? [],
    };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    const c = this.renderer.domElement;
    c.removeEventListener('keydown', this.keyDown);
    c.removeEventListener('keyup', this.keyUp);
    c.removeEventListener('pointerdown', this.pointerDown);
    c.removeEventListener('wheel', this.wheel);
    c.removeEventListener('contextmenu', this.contextMenu);
    c.removeEventListener('webglcontextlost', this.contextLost);
    c.removeEventListener('blur', this.release);
    window.removeEventListener('pointermove', this.pointerMove);
    window.removeEventListener('pointerup', this.pointerUp);
    window.removeEventListener('blur', this.release);
    document.removeEventListener('visibilitychange', this.visibility);
    const materials = new Set<THREE.Material>(),
      textures = new Set<THREE.Texture>(),
      geometries = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geometries.add(o.geometry);
        if (o instanceof THREE.InstancedMesh) o.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          materials.add(m);
          if (m instanceof THREE.MeshBasicMaterial && m.map) textures.add(m.map);
        }
      }
    });
    if (this.scene.background instanceof THREE.Texture) textures.add(this.scene.background);
    textures.forEach((t) => t.dispose());
    materials.forEach((m) => m.dispose());
    geometries.forEach((g) => g.dispose());
    this.scene.clear();
    this.scene.background = null;
    this.art = undefined;
    this.batch = undefined;
    this.playerBatch = undefined;
    this.bodies=[];
    this.playerOffsets.clear();
    this.cameraObstacles = [];
    this.world = undefined;
    this.personal = undefined;
    this.personalWorld = undefined;
    this.dungeon = undefined;
    this.dungeonWorld = undefined;
    this.doors = [];
    this.illumination?.dispose();
    this.illumination = undefined;
    this.state = undefined;
    this.terrain = undefined;
    this.offsets.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    c.remove();
  }
}
