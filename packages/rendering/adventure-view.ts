import { levels, needsBspRings, playableSites as expeditions, isExpedition } from '../core/adventure-expeditions';
import { buildHarbour, seawardHD } from './seaward-view';
import { bloodSense15 } from '../core/blood-abilities15';
import { createSeawardWorld,below } from '../core/seaward-world';
import { harbourTarget, type SeawardState } from '../core/seaward';
import { createExpeditionWorld } from '../core/adventure-entrance';
import { crusherCeilings, movingSectors, swingingLine } from '../core/adventure-malentor';
import { swingingDoor } from './adventure-door';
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
import { itemSlot15, nativeItem15, courtRing15 } from '../core/personal-items15';
import { heroArmor, scale15, localGear15, timeStopped15, warm15 } from '../core/adventure-party';
import { characterManifest,type CharacterPack } from '../import-tools/character-animation-types';
import { characterIdentity,originalCharacterFrames,verified,characterPose } from './character-animation';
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

// Ilien stores the upstairs rooms and tunnels beside the outdoor castle.
// Two-sided WAD edges connect rooms, even where a door starts closed.
// A teleport switches the visible component without touching the simulation.
function sectorComponents(wad: AdventureWorld['wad']) {
  const edges = wad.sectors.map(() => [] as number[]);
  for (const line of wad.lines) {
    const a=wad.sides[line.front]!.sector, b=wad.sides[line.back]?.sector;
    if (b === undefined || a===b) continue;
    edges[a]!.push(b);
    edges[b]!.push(a);
  }
  const component = wad.sectors.map(() => -1);
  for (const {id} of wad.sectors) {
    if(component[id] !== -1) continue;
    const queue=[id];
    component[id]=id;
    for (const sector of queue) for(const to of edges[sector]!) {
      if(component[to] !== -1) continue;
      component[to]=id;
      queue.push(to);
    }
  }
  return component;
}

/** Presentation over a separate headless exploration contract. No campaign access. */
export class AdventureView {
  private renderer: THREE.WebGLRenderer;
  private backend: string;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(72, 1, 1, 20000);
  private cameraControl = new AdventureCamera();
  private componentBySector?: number[];
  private componentByThing?: number[];
  private activeComponent?: number;
  private cameraObstacles: THREE.Object3D[] = [];
  private playerBatch?: ReturnType<typeof billboardBatch>;
  private playerOffsets = new Map<string, number>();
  private bodies:{batch:ReturnType<typeof billboardBatch>;clips:Record<string,{id:string;frames:number;frameMs:number}>;offsets:Map<string,number>}[]=[];
  private get team(){return this.dungeon?.team??this.state?.team}
  chooseDestination?:(command:Extract<PartyCommand,{kind:'cast'|'activate'}>)=>void;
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
      const p=member.sheet, identity=characterIdentity(pack,{id:p.id,avatarId:avatarNumber(p)});
      if(identity.sha256!==p.avatarHash)throw Error('Adventure AVA mismatch for '+p.name);
      const family=pack.families[identity.family]!;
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
  private swings: ReturnType<typeof swingingDoor>[]=[];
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
  private harbour?:ReturnType<typeof buildHarbour>;
  private reading?:SeawardState['log'][number];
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
    private selected: AdventureArt['pack']['sceneId']|'SEAWARD' = 'TUTOR',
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
    canvas.setAttribute('aria-label', selected==='SEAWARD'?'Seaward first-person view':isExpedition(selected) ? 'Original '+expeditions[selected].title+' first-person view' : selected === 'TUTOR' ? 'Original Ruidewash Keep first-person view' : selected === 'NOWEL_KW' ? 'Original Rose Palace first-person view' : 'Original Malentor’s Tower first-person view');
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
      const art = await loadAdventureArt(this.abort.signal, !!this.encounterOptions || this.tutorial, this.selected==='SEAWARD'?'CALRI_KW':this.selected, this.tutorial);
      if (this.disposed) return;
      if(this.selected==='SEAWARD'&&[68,136].some(n=>{
        const id='SCENES/ID'+n+'.AVA';
        return art.pack.resources[id]?.sha256!==(expeditions.CALRI_KW.sources as Record<string,string>)[id];
      }))throw Error('Missing Seaward actor sources.');
      this.world = this.selected==='SEAWARD'?createSeawardWorld():isExpedition(this.selected) ? createExpeditionWorld(art) : this.selected === 'TUTOR' ? createAdventureWorld(art) : this.selected === 'NOWEL_KW' ? createPalaceWorld(art) : createMalentorWorld(art, !!this.entranceParticipant);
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
      const site=this.world.expedition && expeditions[this.world.expedition];
      const doorSectors = site ? [...site.doors,...crusherCeilings(this.world)] : this.world.palace ? PALACE_DOORS : this.dungeonWorld?.doors.map(d => d.sector) ??
        (this.world.walkover ? [this.world.door.sector, this.world.walkover.linkedSector, ...(this.world.tower ? TOWER_DOORS : [])] : [this.world.door.sector]);
      // The shared scene geometry owns original material/texture caching.
      const wad = this.selected === 'DOOM_MW' && !this.world.tower
        ? malentorBoundaryWalls(art.wad, presentedSectors, MALENTOR_LIMITS)
        : art.wad;
      const movingFloors=this.world.expedition && movingSectors(this.world).length ? movingSectors(this.world) :
        this.world.tower && !site && !this.world.palace ? [...TOWER_LIFTS,226] : undefined;
      const level=levels[this.selected];
      if(this.selected==='SEAWARD'){
        this.componentBySector=art.cells.map(c=>Number(below(c.points[0]!.x)));
        this.componentByThing=wad.things.map(t=>Number(below(t.x)));
      } else if(level) {
        this.componentBySector=wad.sectors.map(s=>Number(s.id>=level.sector));
        this.componentByThing=wad.things.map(t=>Number(t.id>=level.thing));
      } else if(this.selected === 'ILIEN_MW') {
        this.componentBySector = sectorComponents(wad);
        this.componentByThing = wad.things.map(t => this.componentBySector![sectorAt(this.world!,t)!]!);
      }
      this.terrain = createBattlefieldGeometry({ wad, images: art.images }, {
        fallbackCells: this.world.expedition ? art.cells.filter(c=>needsBspRings(this.world!.expedition!,c.sector)) : undefined,
        cells: this.selected==='SEAWARD'?art.cells:this.world.regions ? undefined : art.cells.filter((c) => presentedSectors.includes(c.sector)),
        sectors: presentedSectors,
        componentBySector: this.componentBySector,
        skipCeilings: doorSectors,
        movingFloors,
        skipLines: art.wad.lines
          .filter((l) => swingingLine(this.world!,l.id)!==undefined || [l.front, l.back].some((i) => doorSectors.includes(art.wad.sides[i]?.sector ?? -1)))
          .map((l) => l.id),
        nativePegging: true,
        touchingRings: this.tutorial || this.world.tower,
      });
      this.scene.add(this.terrain.group);
      if (movingFloors) {
        this.lift = towerLiftWalls(art,movingFloors,this.terrain.texture);
        this.scene.add(this.lift.group);
      }
      this.doors = doorSectors.map(sector => {
        const door = createAdventureDoor(art, sector, this.terrain!.texture);
        this.scene.add(door.group);
        return { sector, door };
      });
      this.swings=(site?.swings??[]).map(id=>swingingDoor(art,id,this.terrain!.texture));
      for(const leaf of this.swings)this.scene.add(leaf.group);
      this.cameraObstacles = [this.terrain.group, ...this.swings.map(s=>s.group), ...this.doors.map(d => d.door.group)];
      if (this.team||this.dungeon) this.illumination = sceneIllumination(this.cameraObstacles);
      await this.loadParty(art);
      if(this.disposed)return;
      // Adventure packs select shared BACK05 fillers; their BACK01 horizon panels
      // do not select the per-environment filler names used by battlefield packs.
      if(this.selected==='SEAWARD'){
        const tinted=new Set<THREE.Material>();
        for(const mesh of this.terrain.group.children){
          if(mesh instanceof THREE.Mesh && !tinted.has(mesh.material)){
            tinted.add(mesh.material);
            const cold=!!this.componentBySector![mesh.userData.sector];
            mesh.material.color.multiply(new THREE.Color(cold?0x8cbde6:0xffd69a));
          }
        }
        this.harbour=buildHarbour(this.scene,this.terrain.texture,this.renderer,this.terrain.group,()=>{this.dirty=true;});
        this.harbour.lighting.set(seawardHD());
      } else this.scene.background = originalPanorama(art, { upper: 'BACK05Z', lower: 'BACK05X' });
      // Torch 229 sits exactly on the east wall of the original BSP cell.
      // Assign its surface for drawing only. The wall is still impassable.
      const wallTorch = (id:number) => this.selected==='RHOUB_KW' && id===229;
      const things = art.wad.things.filter(t =>
        t.type !== 1 && (wallTorch(t.id) || this.world!.qualifiedSectors.includes(sectorAt(this.world!, t) ?? -1)));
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
          source: this.selected==='SEAWARD'?`HD Seaward · CALRI_KW art type ${t.type}`:`WADS/${level && t.id>=level.thing ? level.second : this.selected === 'DOOM_MW' && this.world?.tower && t.id >= CAVE.thing ? 'DOOM2MW' : this.selected}.WAD @ ${t.offset} · native type ${t.type} · flags ${t.flags}`,
          x: t.x,
          y: t.y,
          facing: (t.angle * Math.PI) / 180,
          nativeType: t.type,
          phase: 0,
          kind: t.type,
          ground: wallTorch(t.id) ? wad.sectors[746]!.floor : this.terrain!.floorAt(t.x, t.y),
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
      !('to' in input&&input.to&&['cast','activate'].includes(String(input.kind)))&&
      !['input', 'look', 'vertical', 'crouch', 'finish', 'retreat','travel'].includes(String(input.kind))
    ) {
      this.feedback = 'Resume exploration before using personal actions.';
      this.changed(this.metrics());
      return { ok: false as const, reason: this.feedback };
    }
    const priorLog=this.state.seaward?.log;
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
    if(this.state.seaward && priorLog!==this.state.seaward.log){
      this.reading=this.state.seaward.log.at(-1);
      this.harbour?.show(this.reading?.id);
      this.setPaused(true);
    }
    // The Seaward HUD already samples the view at 8 Hz. A mouse turn
    // needs a frame immediately, without rebuilding the party panel.
    if(this.harbour && issued.result.ok && typeof input === 'object' && input &&
       'kind' in input && input.kind === 'look') this.dirty=true;
    else this.changed(this.metrics());
    return issued.result;
  }
  closeReading(answer=false) {
    if(!this.reading)return;
    const reply=!!this.state?.seaward?.question;
    this.reading=undefined;
    this.harbour?.show();
    this.setPaused(!!this.state?.seaward?.result && this.state.seaward.log.at(-1)?.id==='bolt');
    if(reply)this.command({kind:'seaward-response',answer});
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
  seawardPortrait(image: HTMLImageElement) {
    this.harbour?.party.portrait(image);
  }
  setSeawardHD(hd: boolean) {
    if (!this.harbour) return;
    this.harbour.lighting.set(hd);
    try { localStorage.setItem('seaward-quality',hd?'HD':'Standard'); } catch { /* session only */ }
    this.dirty=true;
    if(!this.paused)this.renderer.domElement.focus({preventScroll:true});
    this.changed(this.metrics());
  }
  setCameraMode(mode: 'first-person' | 'third-person') {
    if (!this.playerBatch) return;
    this.dragging = false;
    this.cameraControl.mode = mode;
    this.renderer.domElement.setAttribute('aria-label',this.harbour?'Seaward '+mode+' view': `Original ${isExpedition(this.selected)?expeditions[this.selected].title:this.tutorial?'Ruidewash Keep':this.selected==='NOWEL_KW'?'Rose Palace':'Malentor’s Tower'} ${mode} view`);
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
    const animation = art.pack.animations[art.scene.questType]?.['0'];
    if (id) return art.images.get(id);
    const frame = animation && art.sequences.get(animation)?.frames[0];
    if (!frame) return;
    // The FLC canvas includes the entire orbit. Fit the opaque item to
    // the recovery panel without altering the sprite used in the world.
    let left=frame.width, top=frame.height, right=-1, bottom=-1;
    for (let y=0;y<frame.height;y++) for(let x=0;x<frame.width;x++) {
      if (!frame.rgba[4*(y*frame.width+x)+3]) continue;
      left=Math.min(left,x);
      right=Math.max(right,x);
      top=Math.min(top,y);
      bottom=Math.max(bottom,y);
    }
    if(right<left) return;
    const width=right-left+1, height=bottom-top+1, rgba=new Uint8ClampedArray(width*height*4);
    for(let y=0;y<height;y++) {
      const offset=4*((top+y)*frame.width+left);
      rgba.set(frame.rgba.subarray(offset,offset+4*width),4*width*y);
    }
    return {width,height,rgba};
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
  get mapWorld() { return this.world; }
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
      if (this.dungeon?.flightTicks || this.state?.tower?.flightTicks) {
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
    const vertical=this.dungeon?.vertical ?? this.state?.tower?.vertical;
    if (held && vertical && (key === keys.jump || key === keys.crouch)) {
      const direction = this.keys.has(keys.jump) ? 1 : this.keys.has(keys.crouch) ? -1 : 0;
      if (direction !== vertical) this.command({ kind: 'vertical', direction });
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
    if (this.dungeon?.vertical || this.state?.tower?.vertical) this.command({kind:'vertical',direction:0});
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
    const deck=this.harbour&&this.state?.seaward?.arm===1&&below(this.state.position.x)?this.harbour.deck:undefined;
    const surface=ray.intersectObjects(deck?[...this.cameraObstacles,deck]:this.cameraObstacles,true)[0];
    const wall=surface?.distance??Infinity;
    const aim=this.aiming;
    if(aim?.kind==='move'){
      if(surface&&Math.abs(surface.face?.normal.y??0)>.6)this.direct({kind:'order',slots:aim.slots,order:{mode:'move',to:{x:surface.point.x,y:-surface.point.z}}});
      else {this.feedback='Click a visible floor.';this.changed(this.metrics())}
      return;
    }
    let nearest=this.harbour?.opponents.pick(ray,wall);
    for (const hit of ray.intersectObject(this.batch.mesh)) {
      if (hit.instanceId === undefined || !hit.uv || hit.distance > (nearest?.distance??wall)) continue;
      const f = this.batch.current[hit.instanceId];
      if (!f) continue;
      const x = Math.max(0, Math.min(f.image.width - 1, Math.floor(hit.uv.x * f.image.width))),
        y = Math.max(0, Math.min(f.image.height - 1, Math.floor((1 - hit.uv.y) * f.image.height)));
      if (!f.image.rgba[(y * f.image.width + x) * 4 + 3]) continue;
      nearest={index:hit.instanceId,distance:hit.distance};
      break;
    }
    if(nearest){
      const figure = this.batch.figures[nearest.index]!;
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
    }
    this.pendingInput = performance.now();
    this.changed(this.metrics());
  }
  private cameraPose() {
    if (!this.state) return;
    const eye = this.dungeon?.crouching || this.state.tower?.crouching ? 28 : OBSERVER.eye;
    this.cameraControl.pose(this.camera, this.state.position, eye*scale15(this.team), this.cameraObstacles,this.team?.members[this.team.active]?.sheet.id);
  }
  private showComponent() {
    const parts=this.componentBySector;
    if (!parts) return;
    const here=parts[this.state!.position.sector];
    if (here===this.activeComponent) return;
    this.activeComponent=here;
    for (const {sector,door} of this.doors) door.group.visible=parts[sector]===here;
    for (const leaf of this.swings) {
      const wad=this.world!.wad;
      leaf.group.visible=parts[wad.sides[wad.lines[leaf.id]!.front]!.sector]===here;
    }
    // Both Ilien lifts are on the castle grounds.
    if(this.lift)this.lift.group.visible=!!this.world?.expedition && !!levels[this.world.expedition] || here===parts[0];
    const visible=this.terrain!.group.children.filter(mesh => {
      mesh.visible=parts[mesh.userData.sector]===here;
      return mesh.visible;
    });
    this.cameraObstacles=[...visible,...this.doors.map(d=>d.door.group),...this.swings.map(s=>s.group)].filter(o=>o.visible);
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
        !obstruction&&Math.hypot(cx-p.x,cy-p.y)>42 && this.componentBySector?.[p.sector]===this.activeComponent;
      const shown=visible && !this.reading;
      const model=this.harbour?.party.show(h,this.harbour.time,elapsed,
        this.state!.tower?.floors[p.sector]??this.world!.wad.sectors[p.sector]!.floor,
        shown,this.harbour.lighting.hd);
      batch.mesh.visible=shown && !model;
      if(batch.mesh.visible){
        batch.set(0,offsets.get(id)!+pose.frame,{id:h.sheet.id,label:h.sheet.name,source:h.sheet.avatar,x:p.x,y:p.y,ground:p.floor,facing,phase:0,kind:100},this.camera,p.floor,pose.mirror);
        const size=scale15(team);
        if(size!==1){
          const matrix=new THREE.Matrix4();
          batch.mesh.getMatrixAt(0,matrix);
          const origin=new THREE.Vector3(p.x,p.floor,-p.y);
          const center=new THREE.Vector3().setFromMatrixPosition(matrix).sub(origin).multiplyScalar(size).add(origin);
          matrix.scale(new THREE.Vector3(size,size,size)).setPosition(center);
          batch.mesh.setMatrixAt(0,matrix);
        }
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
    if (!this.dirty && now === this.last && !this.paused) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (this.paused && !this.dirty && !this.harbour?.active) {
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
      for(const leaf of this.swings)leaf.update(this.state.tick-(this.state.tower?.swings?.[leaf.id]??Infinity));
      for (const { sector, door } of this.doors)
        door.update(this.dungeon ? this.dungeon.doors[sector]!.height : this.state.tower?.doors[sector]?.height ?? this.state.tower?.ceilings?.[sector] ?? (this.world!.expedition ? this.world!.wad.sectors[sector]!.ceiling : this.state.door.height));
      if(this.lift && this.state.tower) {
        const floors=this.state.tower.floors;
        this.lift.update(floors);
        for (const floor of this.terrain!.floors) {
          const id = floor.userData.sector;
          if (floors[id]!==undefined || floor.position.y!==0) {
            const base = this.world!.wad.sectors[id]!.floor;
            floor.position.y = (floors[id] ?? base) - base;
          }
        }
      }
      this.showComponent();
      if (!this.harbour) this.scene.updateMatrixWorld(true);
      this.cameraPose();
      if(this.state.seaward && this.harbour)this.harbour.update(this.state,this.camera,dt);
      this.presentPlayer();
      const tint=new THREE.Color();
      const bearer=this.team?.members[this.team.active];
      const thermal=bearer?.effects.some(e=>e.name==='infravision')||bearer?.pack.some(i=>i.slot&&i.originalItemId===81);
      this.batch.figures.forEach((f: SceneFigure, i) => {
        let views = this.art!.pack.animations[f.nativeType!];
        let elapsed = this.animationMs,
          once = false;
        const guard = f.id === 'TUTOR/THINGS/0' && this.personal;
        const thing = Number(f.id.split('/').at(-1));
        const enemy = this.state!.tower?.foes.find(g=>g.thing===thing);
        let fallMs=0;
        if (enemy) {
          f.x = enemy.x;
          f.y = enemy.y;
          if (enemy.facing !== undefined) f.facing = enemy.facing;
          if (f.nativeType === 141 && !enemy.hanging) views = this.art!.pack.animations[138];
          if (!enemy.petrified && enemy.action !== 'stand' && enemy.action !== 'drop') {
            const stem = views!['0']!.slice(0, -6);
            elapsed = (this.state!.tick - enemy.since) * 50;
            const fall = this.art!.sequences.get(stem + 'X0.FLC')!;
            fallMs=fall.frameMs*fall.frames.length;
            const frame = enemy.action === 'move' ? 'M' : enemy.action === 'attack' ? 'A' : enemy.action === 'defend' ? 'D'
              : elapsed < fallMs ? 'X' : 'Z';
            if ((this.world!.expedition || this.world!.palace) && frame !== 'X' && frame !== 'Z') {
              const action = frame === 'M' && f.nativeType !== 15 ? 'W' : frame === 'A' && enemy.alternate ? 'F' : frame;
              views = Object.fromEntries(Object.keys(views!).map(v => [v, stem + action + v + '.FLC']));
            } else views = { '0': stem + frame + '0.FLC' };
            once = frame !== 'M';
          }
        }
        const dungeonGuard = this.dungeon?.guards.find(g => f.id === `TUTOR/THINGS/${g.thing}`);
        if (dungeonGuard && this.art!.pack.encounter) {
          const a = dungeonGuard.petrified?'stand':dungeonGuard.action;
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
        const foe=enemy??dungeonGuard;
        if(foe){
          const color=foe.petrified?0x92989c:(foe.hitUntil??0)>this.state!.tick?foe.hue??0xffffff:
            (foe.blindUntil??0)>this.state!.tick?0xad9bdd:
            Math.max(foe.stunnedUntil??0,foe.confusedUntil??0)>this.state!.tick?0x98daaa:
            thermal&&foe.hp&&warm15(f.nativeType!)?0xff7350:0xffffff;
          this.batch!.mesh.setColorAt(i,tint.setHex(color));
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
              : (foe?.petrified||foe&&timeStopped15(this.team))?0:Math.floor(this.animationMs / seq.frameMs) % seq.frames.length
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
        if ((this.world!.expedition || this.world!.palace) && (enemy || f.nativeType === 153)) {
          const sector = this.world!.wad.sectors[sectorAt(this.world!, f)!]!;
          const image = this.art!.images.get(id);
          ground = image ? sector.ceiling - (image.baseline ?? image.height) * 5 / image.scale : this.state!.tower?.floors[sector.id]??sector.floor;
        }
        if (enemy?.hanging || enemy?.action === 'drop') {
          const image = seq!.frames[frame]!;
          const ceiling = this.world!.wad.sectors[sectorAt(this.world!, f)!]!.ceiling;
          const top = ceiling - (image.baseline ?? image.height) * 5 / image.scale;
          const descent = enemy.hanging ? 0 : (this.state!.tick - enemy.since) / 8;
          ground += Math.max(0, top - ground) * (1 - descent * descent);
        }
        const hidden=!!(this.dungeon?.taken.includes(thing) || this.state!.tower?.taken.includes(thing) ||
          this.componentByThing?.[thing] !== this.activeComponent);
        const model=this.harbour && enemy && this.harbour.opponents.present(
          i,f.nativeType!,enemy,ground,f.facing,this.harbour.time,elapsed,
          enemy.action==='dead'?fallMs:seq!.frameMs*seq!.frames.length,
          !hidden&&below(enemy.x)===below(this.state!.position.x),this.harbour.lighting.hd);
        this.batch!.set(
          i,
          this.offsets.get(id)! + frame,
          f,
          this.camera,
          hidden || model ? -20000 : ground,
          mirror,
        );
      });
      if(this.batch.mesh.instanceColor)this.batch.mesh.instanceColor.needsUpdate=true;
      this.batch.mesh.instanceMatrix.needsUpdate = true;
      this.batch.rect.needsUpdate = true;
      const lightBearer=this.team?.members[this.team.active];
      const bright=!!this.dungeon?.utility.lightTicks||!!lightBearer?.effects.some(e=>['light','continual light','infravision'].includes(e.name))||!!lightBearer?.pack.some(i=>i.slot&&i.originalItemId===81)||
        (lightBearer && bloodSense15(lightBearer.sheet.values.bloodline)==='Azrai' ? 'azrai' : false);
      if(bright&&!this.illumination)this.illumination=sceneIllumination(this.cameraObstacles);
      this.illumination?.set(bright);
      if(this.harbour)this.harbour.render(this.camera);
      else this.renderer.render(this.scene,this.camera);
      this.dirty = false;
      if (!this.firstFrameMs) this.firstFrameMs = performance.now() - this.started;
      this.cpuTimes.push(performance.now() - begin);
      if (this.cpuTimes.length > 1800) this.cpuTimes.shift();
      this.frames++;
      if (this.pendingInput !== undefined) {
        this.inputTimes.push(performance.now() - this.pendingInput);
        this.pendingInput = undefined;
      }
      if (now - this.lastUi > (this.harbour ? 125 : 500)) {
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
    // HD has no modal combat screen. Use the party's attacks and enemy attack
    // cycles so turning the camera or changing the leader never ends a fight.
    const tick = this.state?.tick ?? 0;
    const personalCombat = !!(
      this.state?.tower?.foes.some(g => g.hp > 0 &&
        (g.next > 0 || g.action === 'attack' || g.action === 'defend' || g.action === 'drop')) ||
      this.dungeon?.guards.some(g => g.hp > 0 && g.nextAttack > tick) ||
      team?.members.some(m => m.hp > 0 && m.action === 'A' && m.until > tick)
    );
    const personalItems=hero?.items.filter(id=>!this.state?.tower?.healing?.used.includes(id))??[];
    return {
      musicCues: this.art?.musicCues,
      personalCombat,
      party:team,aiming:this.aiming?.kind,armor:hero&&this.world?heroArmor(hero,this.world):undefined,
      pack:personalItems.map(thing=>{
        const type=this.world!.wad.things[thing]!.type;
        const id=nativeItem15[type]??0;
        const equipped=!!hero&&!!localGear15(hero,thing)?.slot;
        return {thing,type,equipped,name:(this.dungeon?DUNGEON_ITEMS:expeditionItems(this.world!))[type],equip:!this.dungeon&&!!itemSlot15(id)&&!courtRing15(id),charges:this.dungeon?undefined:team?.charges[thing]};
      }).filter(it=>it.equip||it.charges!==undefined||(team?.members.length??0)>1),
      pickup: (foe || (this.dungeon && this.facingOpponent())) ? undefined : pickups.target,
      towerItems: this.state?.tower && this.world
        ? { nearby: pickups.nearby, inventory: towerInventory(this.world, {...this.state.tower,taken:personalItems}) } : undefined,
      foeEffects: [foe||goblin].flatMap(g=>g?[
        ['Blind',g.blindUntil],['Confused',g.confusedUntil],['Stunned',g.stunnedUntil],['Afraid',g.afraidUntil]
      ].flatMap(([name,until])=>typeof until==='number'&&until>this.state!.tick?[name+' '+Math.ceil((until-this.state!.tick)/20)+'s']:[]):[]),
      melee: foe ? { name:towerName(this.world!.wad.things[foe.thing]!.type===141?138:this.world!.wad.things[foe.thing]!.type), hp:foe.hp, max:foe.max } : goblin?{name:"Goblin Guard",hp:goblin.hp,max:goblin.maximumHP}:undefined,
      ready: !!this.state,
      disposed: this.disposed,
      reading:this.reading,
      station:this.world&&this.state?.seaward?harbourTarget(this.world,this.state,adventureLineClear)?.id:undefined,
      paused: this.paused,
      state: this.state
        ? {
            tick: this.state.tick,
            position: { ...this.state.position },
            mapped: this.state.mapped,
            seaward:this.state.seaward,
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
      harbourHD: this.harbour?.lighting.stats,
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
            'The campaign owns party admission, action cost and settlement on return.',
            'The two tutorial guards use stationary melee AI. Pursuit and critical hits remain outside this tutorial.',
            'Ascending combat, recovery, jump and flight timing, illumination, blast sizes and spell saves use HD rules.',
            'Native camera, remaps, shading, original movement/door clock and scene audio are not retail-certified. Special 211 has no SCN dialogue mapping.',
          ]
        : this.entranceParticipant
        ? (this.art?.pack.unsupported ?? []).filter(s => !s.startsWith('SCN [Music]')).map(s =>
            s.startsWith('Original music and ambient cues') ? 'Original ambient cues are retained as scene references.' :
            s.startsWith('Malentor entrance inspection only:')
              ? 'The saved campaign owns admission and return. Combat uses a local clock and moving opponents.'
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
    this.harbour?.dispose();
    this.harbour=undefined;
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
    this.scene.traverse(o=>{if(o instanceof THREE.Mesh&&o.material instanceof THREE.MeshLambertMaterial&&o.material.map)textures.add(o.material.map)});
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
    this.swings=[];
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
