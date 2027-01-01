import { answerVey, harbourBarrier, harbourStep, observeHarbour, type SeawardState } from './seaward';
import { levels, playableSites as expeditions, type Expedition } from './adventure-expeditions';
import {partyCommands} from './adventure-party-command';
import { scale15, hasEffect15, hovering15, jumpFactor15, slowFall15, timeStopped15, copyParty, issueParty, advanceParty, capture, continueParty, animate, activeHero, type AdventureParty } from './adventure-party';
import { z } from 'zod';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import { freezeData, frozenLookup } from './immutable-data';
import type {
  AdventureSpace,
  AdventurePack,
  decodeAdventureScene,
} from '../import-tools/adventure';
import { pointInConvex, pointSegmentDistance, cross } from '../import-tools/scene-space';
import { pointInRing } from '../import-tools/battlefield';
import { swingingLine, triggerPit, lockType, advanceTower, healAtPalace, collectTowerItem, copyTower, raiseTowerDoor, expeditionItems, useTower, type TowerState } from './adventure-malentor';
import { CAVE, CAVE_BARS } from '../import-tools/adventure';

export const ADVENTURE_CONTRACT = 'TUTOR-entrance-v1';
export const TUTOR_WAD_SHA = 'c2b9ce8527bd35271ba088ae5c9915dd9bd04b1a29c7377794da56be9128f2f6';
export const TUTOR_SCN_SHA = '48fca54448bf20c67368676f383b067ae54fe3ed4e7d396cf93604512ce19a8c';
export const EXPLORATION_TICK_MS = 50;
export const OBSERVER = {
  height: 70,
  eye: 64,
  radius: 12,
  speed: 160,
  step: 35,
  reach: 100,
} as const;
type Point = { x: number; y: number };
export function createAdventureWorld(
  input: AdventureSpace & { scene: ReturnType<typeof decodeAdventureScene>; pack: AdventurePack },
) {
  const { wad, cells, scene, pack } = input;
  if (
    pack.resources['WADS/TUTOR.WAD']?.sha256 !== TUTOR_WAD_SHA ||
    pack.resources['SCENES/TUTOR.SCN']?.sha256 !== TUTOR_SCN_SHA ||
    wad.lines.length !== 418 ||
    wad.sectors.length !== 96 ||
    cells.length > 226 ||
    scene.wad.toUpperCase() !== 'TUTOR.WAD'
  )
    throw Error('Unqualified original Adventure geometry');
  const spawn = wad.things.find((t) => t.type === 1);
  if (!spawn || wad.things.filter((t) => t.type === 1).length !== 1)
    throw Error('An unambiguous original player start is required');
  const door = wad.sectors[2]!;
  if (
    door.floor !== 0 ||
    door.ceiling !== 0 ||
    ![13, 14].every(
      (id) => wad.lines[id]!.special === 1 && wad.sides[wad.lines[id]!.back]!.sector === 2,
    )
  )
    throw Error('Unqualified entrance door');
  const data = {
    wad,
    cells,
    qualifiedSectors: [0, 1, 2, 3, 4, 5, 93],
    dialogs: scene.dialogs,
    opening: scene.opening,
    spawn: { id: spawn.id, x: spawn.x, y: spawn.y, angle: spawn.angle },
    door: { sector: 2, lines: [13, 14], closed: 0, open: wad.sectors[3]!.ceiling - 10, rate: 6 },
  };
  return freezeData({ ...data, fingerprint: overlayFingerprint(JSON.parse(JSON.stringify(data))) });
}
export type AdventureWorld = ReturnType<typeof createAdventureWorld> & {
  /** Optional exact source rings, when a selected scene's BSP polygonization differs. */
  regions?: { sector: number; rings: Point[][] }[];
  /** Source-paired ceilings move together, driven by one crossing in the selected area. */
  walkover?: { line: number; linkedSector: number };
  tower?: boolean;
  palace?: boolean;
  expedition?: Expedition | 'SEAWARD';
};
/** Explicit full-tutorial movement policy; omitted by the frozen entrance readers. */
export interface AdventureMotion {
  ceilings: Record<number, number>;
  height: number;
  scale?: number;
  feet: number;
  airborne: boolean;
  ticks: number;
  inputs: number;
  speedMultiplier?: number;
}
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const adventureDescriptor = z.strictObject({
  version: z.literal(1),
  contract: z.literal(ADVENTURE_CONTRACT),
  id: z.string().regex(/^TUTOR:[a-f0-9]{16}$/),
  world: hash,
  wad: z.literal(TUTOR_WAD_SHA),
  scene: z.literal(TUTOR_SCN_SHA),
  seed: z.number().int().min(0).max(0xffffffff),
  mode: z.literal('exploration-observer'),
  party: z.tuple([]),
  returnAuthority: z.literal('none'),
});
const axis = z.union([z.literal(-1), z.literal(0), z.literal(1)]);
const heldSchema = z.strictObject({
  forward: axis,
  strafe: axis,
  turn: axis,
  pitch: axis,
  run: z.boolean(),
});
export const adventureCommand = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('input'), held: heldSchema }),
  z.strictObject({
    kind: z.literal('look'),
    yaw: z.number().int().min(0).max(3599),
    pitch: z.number().int().min(-700).max(700),
  }),
  z.strictObject({ kind: z.literal('use') }),
  z.strictObject({ kind: z.literal('finish') }),
]);
// Inspections retain the smaller command set. Both admitted expeditions use these controls.
export const expeditionCommand = z.discriminatedUnion('kind', [
  ...adventureCommand.options,
  ...partyCommands,
  z.strictObject({ kind: z.literal('attack') }),
  z.strictObject({ kind: z.literal('defend') }),
  z.strictObject({ kind: z.literal('retreat') }),
  z.strictObject({ kind: z.literal('jump') }),
  z.strictObject({ kind: z.literal('crouch'), held: z.boolean() }),
]);
export const towerCommand = z.discriminatedUnion('kind', [
  ...expeditionCommand.options,
  z.strictObject({kind:z.literal('seaward-response'), answer:z.boolean()}),
  z.strictObject({ kind: z.literal('fly') }),
  z.strictObject({ kind: z.literal('vertical'), direction: z.literal([-1,0,1]) }),
  z.strictObject({ kind: z.literal('heal'), nativeType: z.union([z.literal(211),z.literal(213),z.literal(286)]) }),
  // Spider's Lair has the largest placement table. towerNearby also checks the active WAD.
  z.strictObject({ kind: z.literal('take'), thing: z.number().int().min(0).max(767) }),
]);
export type AdventureCommand = z.infer<typeof towerCommand>;
export interface AdventureState<D = z.infer<typeof adventureDescriptor>> {
  descriptor: D;
  tick: number;
  rng: number;
  position: Point & { floor: number; sector: number; yaw: number; pitch: number };
  held: z.infer<typeof heldSchema>;
  door: { height: number; goal: number };
  seen: number[];
  /** Derived by walking the replay. Never accepted as checkpoint input. */
  mapped?: readonly number[];
  dialog: number;
  feedback: string;
  inputs: { tick: number; command: AdventureCommand }[];
  phase: 'exploring' | 'ended';
  reason?: 'returned' | 'combat-inputs-unqualified' | 'review-limit' | 'defeated' | 'retreated';
  tower?: TowerState;
  seaward?: SeawardState;
  team?: AdventureParty;
}
export const idleAdventureInput = () => ({
  forward: 0 as const,
  strafe: 0 as const,
  turn: 0 as const,
  pitch: 0 as const,
  run: false,
});
export function createAdventure(world: AdventureWorld, input?: unknown): AdventureState {
  const descriptor = adventureDescriptor.parse(
    input ?? {
      version: 1,
      contract: ADVENTURE_CONTRACT,
      id: 'TUTOR:' + world.fingerprint.slice(0, 16),
      world: world.fingerprint,
      wad: TUTOR_WAD_SHA,
      scene: TUTOR_SCN_SHA,
      seed: 0x52554944,
      mode: 'exploration-observer',
      party: [],
      returnAuthority: 'none',
    },
  );
  if (
    descriptor.world !== world.fingerprint ||
    descriptor.id !== 'TUTOR:' + world.fingerprint.slice(0, 16)
  )
    throw Error('Adventure descriptor belongs to different source geometry');
  const sector = sectorAt(world, world.spawn);
  if (sector === undefined) throw Error('Original start is outside the qualified BSP floor');
  return {
    descriptor,
    tick: 0,
    rng: descriptor.seed,
    position: {
      x: world.spawn.x,
      y: world.spawn.y,
      floor: world.wad.sectors[sector]!.floor,
      sector,
      yaw: world.spawn.angle * 10,
      pitch: 0,
    },
    held: idleAdventureInput(),
    door: { height: world.door.closed, goal: world.door.closed },
    seen: [],
    dialog: world.opening,
    feedback: 'Follow the original entrance corridor. Approach the first door and use it.',
    inputs: [],
    phase: 'exploring',
  };
}
// Immutable broad phase only. Keep the original ring order and all exact wall tests.
// The 256-unit margin covers the longest palace sight ray and the collision radius.
function palaceIndex(w: AdventureWorld) {
  const regions = new Map<number, NonNullable<AdventureWorld['regions']>>();
  const lines = new Map<number, AdventureWorld['wad']['lines']>();
  const contact=new Map<number,AdventureWorld['wad']['lines']>();
  function add<T>(map: Map<number,T[]>, value:T, points:Point[], pad:number) {
    const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
    const right=Math.floor((Math.max(...xs)+pad)/256), top=Math.floor((Math.max(...ys)+pad)/256);
    for(let x=Math.floor((Math.min(...xs)-pad)/256); x<=right; x++)
      for(let y=Math.floor((Math.min(...ys)-pad)/256); y<=top; y++) {
        const key=x*1024+y;
        let list=map.get(key);
        if (!list) map.set(key,list=[]);
        list.push(value);
      }
  }
  for(const r of w.regions!) add(regions,r,r.rings.flat(),0);
  for(const l of w.wad.lines) add(lines,l,[w.wad.vertices[l.start]!, w.wad.vertices[l.end]!],256);
  for(const l of w.wad.lines) add(contact,l,[w.wad.vertices[l.start]!, w.wad.vertices[l.end]!],OBSERVER.radius);
  return {regions,lines,contact};
}
const gridKey = (p:Point) => Math.floor(p.x/256)*1024+Math.floor(p.y/256);
const contactLines = (w:AdventureWorld,p:Point) =>
  (w.regions ? frozenLookup(w,palaceIndex)?.contact.get(gridKey(p)) : undefined) ?? w.wad.lines;
const nearLines = (w:AdventureWorld,p:Point) =>
  (w.regions ? frozenLookup(w,palaceIndex)?.lines.get(gridKey(p)) : undefined) ?? w.wad.lines;

export function sectorAt(w: AdventureWorld, p: Point) {
  const regions = (w.regions ? frozenLookup(w,palaceIndex)?.regions.get(gridKey(p)) : undefined) ?? w.regions;
  if (regions) return regions.find(r => r.rings.filter(ring => pointInRing(p, ring)).length % 2 === 1)?.sector;
  return w.cells.find((c) => pointInConvex(p, c.points))?.sector;
}
const ceiling = (w: AdventureWorld, s: AdventureState<unknown>, id: number, m?: AdventureMotion) =>
  m?.ceilings[id] ?? s.tower?.ceilings?.[id] ?? s.tower?.doors[id]?.height ?? (id === w.door.sector || id === w.walkover?.linkedSector ? s.door.height : w.wad.sectors[id]!.ceiling);
const groundLevel = (w: AdventureWorld, s: AdventureState<unknown>) =>
  s.tower?.floors[s.position.sector] ?? w.wad.sectors[s.position.sector]!.floor;
export const waterSector15=(sec:AdventureWorld['wad']['sectors'][number])=>
  [60,61].includes(sec.special)||/WATER|WATR|FWAT/i.test(sec.floorTexture);
export const bodyHeight = (crouching: boolean) => crouching ? 32 : OBSERVER.height;
export const jumpSpeed = 220, runningJumpSpeed = 280;
export function stepGravity(body: { velocity: number }, feet: number, ground: number, top: number, feather=false) {
  body.velocity -= feather && body.velocity<=0 ? 20/6 : 20;
  if(feather)body.velocity=Math.max(body.velocity,-60);
  const next = Math.max(ground, Math.min(top, feet + body.velocity / 20));
  if (next === ground) body.velocity = 0;
  return next;
}
const copy = <D>(s: AdventureState<D>): AdventureState<D> => ({
  ...s,
  position: { ...s.position },
  held: { ...s.held },
  door: { ...s.door },
  ...(s.tower ? { tower: copyTower(s.tower) } : {}),
  ...(s.seaward ? {seaward:{...s.seaward}} : {}),
  ...(s.team ? {team:copyParty(s.team)}:{}),
  seen: [...s.seen],
  inputs: [...s.inputs],
});
// Ansien's raised dais has three unusually high narrow stair treads.
export function climbStep(w:AdventureWorld,a:number,b:number) {
  if(!w.expedition)return OBSERVER.step;
  if(w.wad.sectors[a]!.special===16 || w.wad.sectors[b]!.special===16 ||
     w.expedition==='ANSIE_TW' && (a===502||b===502))return 268;
  if(w.expedition==='ANSIE_TW' && [a,b].every(n=>[345,168,169,344,167].includes(n)))return 44;
  return OBSERVER.step;
}
function lineBlocked(
  w: AdventureWorld,
  s: AdventureState<unknown>,
  line: AdventureWorld['wad']['lines'][number],
  m?: AdventureMotion,
  reaching = false,
) {
  const front = w.wad.sides[line.front]!.sector,
    back = w.wad.sides[line.back]?.sector;
  if (back === undefined) return true;
  if (s.seaward && harbourBarrier(w,s.seaward,line))return true;
  if (line.flags & 1) {
    const swing = swingingLine(w,line.id);
    if (swing===undefined || s.tick - (s.tower?.swings?.[swing] ?? Infinity) < 18) return true;
  }
  const a = w.wad.sectors[front]!,
    b = w.wad.sectors[back]!;
  if (!w.qualifiedSectors.includes(front) || !w.qualifiedSectors.includes(back)) return true;
  if (!m && !s.tower && (a.special || b.special)) return true;
  if (s.tower && !w.expedition && !w.palace && line.id === 212 && s.position.sector!==61 && !s.tower.caveEntryArmed) return true;
  const step=climbStep(w,front,back);
  const fa=s.tower?.floors[front]??a.floor, fb=s.tower?.floors[back]??b.floor;
  // A hand can reach over a shelf that is too high to step onto. Keep solid
  // walls, unqualified sectors, shut doors and large drops impassable.
  if (reaching) return Math.max(Math.abs(fa - s.position.floor), Math.abs(fb - s.position.floor)) > OBSERVER.height ||
    Math.min(ceiling(w, s, front), ceiling(w, s, back)) - Math.max(fa, fb) < bodyHeight(true);
  return (
    Math.min(ceiling(w, s, front, m), ceiling(w, s, back, m)) - Math.max(fa, fb, m?.feet ?? -Infinity) <
      (m?.height ?? bodyHeight(!!s.tower?.crouching)*scale15(s.team)) ||
    Math.max(fa, fb) > s.position.floor + step ||
    (!m && Math.min(fa, fb) < s.position.floor - step &&
      // A landing may still overlap the lip within the collision radius.
      // tryMove checks the destination height separately before crossing.
      !(w.expedition && expeditions[w.expedition].version >= 12 &&
        (s.position.sector===front || s.position.sector===back) &&
        s.position.floor===Math.max(fa,fb)))
  );
}
function rayDistance(p: Point, d: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    den = d.x * dy - d.y * dx;
  if (Math.abs(den) < 1e-9) return;
  const x = a.x - p.x,
    y = a.y - p.y,
    t = (x * dy - y * dx) / den,
    u = (x * d.y - y * d.x) / den;
  return t >= 0 && u >= 0 && u <= 1 ? t : undefined;
}
/** Neutral source-wall sight test, shared by personal inspection/combat; no actor commands. */
export function adventureLineClear(w: AdventureWorld, s: AdventureState<unknown>, from: Point, to: Point, m?: AdventureMotion, reaching = false) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (!length) return true;
  const direction = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  return !(length <= 256 ? nearLines(w,from) : w.wad.lines).some(line => {
    const distance = rayDistance(from, direction, w.wad.vertices[line.start]!, w.wad.vertices[line.end]!);
    if (distance === undefined || distance <= 1e-6 || distance >= length - 1e-6) return false;
    if (!reaching && s.tower && !w.expedition && !w.palace && [120,271].some(id=>[line.front,line.back].some(i=>w.wad.sides[i]?.sector===id))) return false;
    return lineBlocked(w, s, line, m, reaching);
  });
}
export function towerNearby(w: AdventureWorld, s: AdventureState<unknown>) {
  const p = s.position, tower = s.tower;
  if (!tower || !w.tower || s.phase !== 'exploring') return [];
  const items = expeditionItems(w);
  const site = w.expedition && expeditions[w.expedition];
  const guarded = site && 'guardian' in site && tower.foes.some(f=>f.thing===site.guardian && f.hp>0);
  return w.wad.things.filter(t => {
    if (guarded && t.id === site.quest.thing) return false;
    if (!items[t.type] || tower.taken.includes(t.id) || Math.hypot(t.x - p.x, t.y - p.y) > OBSERVER.reach)
      return false;
    const sector = sectorAt(w, t);
    return sector !== undefined && w.qualifiedSectors.includes(sector) &&
      Math.abs((tower.floors[sector] ?? w.wad.sectors[sector]!.floor) - p.floor) <= OBSERVER.height &&
      adventureLineClear(w, s, p, t, undefined, true);
  });
}
/** Facing/range/occlusion are checked by the headless simulation, never by rendered hitboxes. */
export function adventureTarget(w: AdventureWorld, s: AdventureState<unknown>, m?: AdventureMotion) {
  const yaw = (s.position.yaw * Math.PI) / 1800,
    d = { x: Math.cos(yaw), y: Math.sin(yaw) };
  const hits = nearLines(w,s.position).flatMap((line) => {
    // Aerele's switch is recessed six units into a 22-unit-high
    // opening. Cast the interaction ray through the recess to the panel.
    if ((w.expedition==='AEREL_MW' && line.id===2756) ||
        (w.expedition==='MOONS_KW' && line.id===1753)) return [];
    const swing=swingingLine(w,line.id);
    const special=swing===undefined ? line.special : w.wad.lines[swing]!.special;
    const key=lockType(special);
    if (!lineBlocked(w, s, line, m) && ![1, 118, 13, 14, 29, 40, 42, 60].includes(line.special)) return [];
    // Some trigger lines are only twelve units in front of a different door.
    // Once their linked ceilings have risen, allow targeting the panel behind.
    if (w.palace && line.special === 29 && s.tower && !w.wad.sectors.some(sec =>
      sec.tag === line.tag && s.tower!.doors[sec.id]?.goal === sec.floor)) return [];
    const distance = rayDistance(
      s.position,
      d,
      w.wad.vertices[line.start]!,
      w.wad.vertices[line.end]!,
    );
    return distance !== undefined && distance <= OBSERVER.reach
      ? [{ line: line.id, distance, supported: w.door.lines.includes(line.id),
          hint: w.expedition ? (key ? expeditionItems(w)[key]+' lock' : [13,14,29,30,40].includes(special) ? 'Operate switch' : swing!==undefined||[1,118].includes(special) ? 'Open door' : undefined) : w.palace ? (line.special === 29 ? 'Operate linked doors' : line.special === 69 ? 'Stone lock' :
            line.special === 63 ? 'Blue lock' : line.special === 1 ? 'Open door' : undefined) : undefined }]
      : [];
  });
  return hits.sort((a, b) => a.distance - b.distance || a.line - b.line)[0];
}
export function issueAdventure<D>(s: AdventureState<D>, w: AdventureWorld, input: unknown, inputBudget = 2048) {
  const parsed = (s.tower && w.tower ? towerCommand : adventureCommand).safeParse(input);
  const reject = (reason: string) => ({ state: s, result: { ok: false as const, reason } });
  if (!parsed.success)
    return reject(
      'Unsupported Adventure command. Personal combat, inventory and campaign returns are unavailable.',
    );
  if (s.phase !== 'exploring')
    return reject('This exploration has ended. Export or return to the campaign.');
  if (s.inputs.length >= (s.tower ? 8192 : inputBudget)) return reject('Exploration command budget reached.');
  const c = parsed.data,
    n = copy(s);
  if(timeStopped15(s.team)&&['take','heal','fly','attack','seaward-response'].includes(c.kind))
    return reject('Time Stop · move or open a door.');
  if(c.kind==='seaward-response'){
    const failure=answerVey(n,c.answer);
    if(failure)return reject(failure);
  }else if(n.seaward?.question && !['finish','retreat','input','look','crouch'].includes(c.kind))
    return reject('Finish the conversation on the gallery.');
  if(c.kind==='blood'||c.kind==='travel'||c.kind==='control'||c.kind==='order'||c.kind==='give'||c.kind==='cast'||c.kind==='equip'||c.kind==='activate'||c.kind==='pack'){
    const error=issueParty(n,w,c);
    if(error)return reject(error);
  }
  if (c.kind === 'input') n.held = c.held;
  if (c.kind === 'look') {
    n.position.yaw = c.yaw;
    n.position.pitch = c.pitch;
  }
  if (c.kind === 'finish' || c.kind === 'retreat') {
    n.phase = 'ended';
    n.reason = c.kind === 'retreat' ? 'retreated' : 'returned';
    if (c.kind === 'retreat') n.feedback = 'Withdrawing. End the visit to return without completing the quest.';
    n.held = idleAdventureInput();
  }
  if (c.kind === 'fly') {
    const t=n.tower;
    if(!w.expedition || !t?.healing || !n.team || !t.hp || t.flightTicks) return reject('Cannot fly now.');
    const dose=activeHero(n).items.find(id=>w.wad.things[id]!.type===214&&!t.healing!.used.includes(id));
    if(dose===undefined)return reject('No remaining flying potion.');
    t.healing.used.push(dose);
    t.flightTicks=2400;
    t.vertical=0;
    t.velocity=0;
    n.feedback='Flying. Hold Space to rise or C to descend.';
  }
  if(c.kind==='vertical'){
    if(!n.tower?.flightTicks)return reject('A flying potion is required.');
    n.tower.vertical=c.direction;
  }
  if (n.tower && c.kind === 'jump') {
    if(n.tower.flightTicks)return reject('Hold Space to rise.');
    if (n.tower.velocity || n.position.floor !== groundLevel(w, n)) return reject('Land before jumping again.');
    // A running take-off can clear the raised landings from a sill.
    n.tower.velocity = w.expedition && expeditions[w.expedition].version >= 12 &&
      s.held.run && s.held.forward > 0 ? runningJumpSpeed : jumpSpeed;
    if(n.team&&hasEffect15(activeHero(n),'striding'))n.tower.velocity*=2;
  }
  if (n.tower && c.kind === 'crouch') {
    n.tower.crouchHeld = c.held;
    n.tower.crouching = c.held || ceiling(w, n, n.position.sector) - n.position.floor < OBSERVER.height*scale15(n.team);
  }
  if (n.tower && c.kind === 'defend') {
    n.tower.defending = true;
    if(n.team)animate(activeHero(n),'D',s.tick,12);
    n.feedback = 'Defending. +4 AC until your next strike.';
  }
  if (c.kind === 'heal') {
    const failure = healAtPalace(w, n, c.nativeType);
    if (failure) return reject(failure);
  }
  if (c.kind === 'take') {
    if (!towerNearby(w, s).some(t => t.id === c.thing))
      return reject('Move closer to an uncollected item with a clear path to it.');
    collectTowerItem(w, n, c.thing);
  }
  if ((c.kind === 'use' || c.kind === 'attack') && n.tower) {
    const failure = useTower(w, n, adventureTarget(w, n)?.line, adventureLineClear, c.kind === 'attack');
    if (failure) return reject(failure);
  } else if (c.kind === 'use') {
    if (w.walkover) return reject('Walk across the wooden hall to operate both doors. Later exits remain closed.');
    if (!w.door.lines.length)
      return reject('This entrance is an inspection. Later doors and exits are not activated.');
    const target = adventureTarget(w, s);
    if (!target?.supported)
      return reject(
        target
          ? 'This wall or later interaction is outside the entrance slice.'
          : 'Move closer and face the first door.',
      );
    if (
      s.door.goal !== w.door.closed &&
      (s.position.sector === w.door.sector ||
        w.door.lines.some((id) => {
          const l = w.wad.lines[id]!;
          return (
            pointSegmentDistance(s.position, w.wad.vertices[l.start]!, w.wad.vertices[l.end]!) <
            OBSERVER.radius + 1
          );
        }))
    )
      return reject('Step clear of the doorway before closing it.');
    n.door.goal = n.door.goal === w.door.closed ? w.door.open : w.door.closed;
    n.feedback = n.door.goal ? 'Opening the entrance door.' : 'Closing the entrance door.';
  }
  if(n.team)capture(n,w);
  n.inputs.push({ tick: s.tick, command: c });
  return { state: n, result: { ok: true as const } };
}
export function tryMove(s: AdventureState<unknown>, w: AdventureWorld, to: Point, m?: AdventureMotion, probe=false) {
  const sector = sectorAt(w, to);
  if (sector === undefined || !w.qualifiedSectors.includes(sector)) return false;
  const ground = w.wad.sectors[sector]!;
  const floor = s.tower?.floors[sector] ?? ground.floor;
  const step=climbStep(w,sector,s.position.sector);
  if (s.tower?.foes.some(g => g.hp && !g.hanging && Math.hypot(to.x-g.x,to.y-g.y)<(10+12*scale15(s.team)))) return false;
  if (
    (!m && !s.tower && ground.special) ||
    (m ? floor > s.position.floor + step : Math.abs(floor - s.position.floor) > step) ||
    ceiling(w, s, sector, m) - Math.max(floor, m?.feet ?? floor) < (m?.height ?? bodyHeight(!!s.tower?.crouching)*scale15(s.team))
  )
    return false;
  for (const line of contactLines(w,to))
    if (
      pointSegmentDistance(to, w.wad.vertices[line.start]!, w.wad.vertices[line.end]!) <
        OBSERVER.radius*(m?.scale??scale15(s.team)) && lineBlocked(w, s, line, m)
    ) {
      // Landing beside a step can leave part of the radius over its lip.
      // Permit separation on the same side, never another crossing.
      const a = w.wad.vertices[line.start]!, b = w.wad.vertices[line.end]!;
      const leavingGate = s.tower && !w.expedition && !w.palace && line.id===212 && sector===62;
      if ((w.expedition || leavingGate) && sector === s.position.sector && !(line.flags & 1) &&
          w.wad.sides[line.back] && cross(a,b,s.position) * cross(a,b,to) >= 0 &&
          pointSegmentDistance(to,a,b) > pointSegmentDistance(s.position,a,b)) continue;
      return false;
    }
  const from = { x: s.position.x, y: s.position.y };
  s.position = { ...s.position, ...to, sector, floor: m ? Math.max(m.feet, floor) : floor };
  if(probe)return true;
  if(s.seaward){harbourStep(s,w,from);return true;}
  if (w.expedition && s.tower) {
    const walk=expeditions[w.expedition].walk;
    for(const id of walk) {
      const line=w.wad.lines[id]!, a=w.wad.vertices[line.start]!, b=w.wad.vertices[line.end]!;
      const before=cross(a,b,from), after=cross(a,b,to);
      if ((before<0)===(after<0) || cross(from,to,a)*cross(from,to,b)>0) continue;
      // SCN 138 names the upper mound. II 1175 is the threshold beyond
      // the four trap posts. The one-shot closure still bars the way back.
      const moundExit = w.expedition==='BARRO_MW' && id===1705;
      if (moundExit || line.special===39 || line.special===11) {
        if (before>=0) continue;
        const link=levels[w.expedition]?.links.find(([source])=>source===id);
        // Lofton II 490 has no 908 landing. The opposite stair is the
        // paired 907 approach. Land 64 units inside it, clear of the gate.
        const stair = w.expedition==='LOFTO_MW' && id===2922;
        // RHOUB_KW has adjacent 528/529/530 pads. 529 lacks an arrival and
        // 530 has two. Keep the first for 530 and use its spare for 529.
        const westPad=w.expedition==='RHOUB_KW' && id===3477;
        const dest=westPad ? w.wad.lines[3556] : moundExit ? w.wad.lines[412] : stair ? w.wad.lines[791] :
          line.special===11 ? link && w.wad.lines[link[1]] :
          w.wad.lines.find(l=>l.id!==id && l.tag===line.tag);
        if(!dest)continue;
        const p=w.wad.vertices[dest.start]!, q=w.wad.vertices[dest.end]!;
        // First other tagged line in WAD order. The two tag-681 sources
        // in Ilien share one unmarked destination (2891). Preserve yaw.
        const dst=w.wad.sides[dest.front]!.sector;
        s.position={...s.position,x:(p.x+q.x)/2,y:(p.y+q.y)/2-(stair?64:0),sector:dst,floor:s.tower.floors[dst]??w.wad.sectors[dst]!.floor};
        s.tower.velocity=0;
        s.feedback='You emerge on another landing.';
        return true;
      }
      if(timeStopped15(s.team)) continue;
      if ([38,41].includes(line.special) && triggerPit(w,s.tower,line.special,line.tag)) continue;
      if ([7,56,57].includes(line.special) && s.tower.platforms) {
        for(const sec of w.wad.sectors) if(sec.tag===line.tag && !(line.special===56 && s.tower.floors[sec.id]!==undefined))
          s.tower.platforms[sec.id]??=s.tick;
        s.feedback='Stone grinds against stone.';
        continue;
      }
      if ([10,12,41].includes(line.special) && s.tower.platforms) {
        for(const sec of w.wad.sectors) if(sec.tag===line.tag) s.tower.platforms[sec.id]=s.tick;
        s.feedback=line.special===10?'The lift descends.':'The stone platform rises.';
        continue;
      }
      for(const sec of w.wad.sectors) if(sec.tag===line.tag && s.tower.doors[sec.id]) raiseTowerDoor(w,s.tower,sec.id);
    }
  }
  if (s.tower && !w.expedition && !w.palace) {
    const tower = s.tower;
    // Apply each source trigger to the accepted swept segment only. The
    // negative half-plane is the WAD front; land at the tagged midpoint.
    for (const id of [123, 686, 212, 1006, 1094, 1098, CAVE.line + 619, CAVE.line + 663]) {
      const line = w.wad.lines[id]!, a = w.wad.vertices[line.start]!, b = w.wad.vertices[line.end]!;
      const before = cross(a, b, from), after = cross(a, b, to);
      if ((before < 0) === (after < 0) || cross(from, to, a) * cross(from, to, b) > 0) continue;
      // DOOM2MW declares exit 513 but lacks its trigger. The raised west
      // stair is behind the bars. Do not reopen them or skip the trap.
      const westStair = id === CAVE.line + 619;
      if (westStair || line.special === 39 || line.special === 11) {
        if (westStair ? before < 0 : before >= 0) continue;
        const dest = w.wad.lines[westStair ? 208 : id === 123 ? 683 : id === 686 ? 689 : CAVE.line + 5]!;
        const a2 = w.wad.vertices[dest.start]!, b2 = w.wad.vertices[dest.end]!;
        const dst = w.wad.sides[dest.back]!.sector;
        s.position = { ...s.position, x: (a2.x + b2.x) / 2, y: (a2.y + b2.y) / 2,
          sector: dst, floor: w.wad.sectors[dst]!.floor };
        tower.velocity = 0;
        tower.caveEntryArmed = false;
        s.feedback = westStair ? 'You return to the tower.' : id === 212 ? 'You enter the caves beneath Malentor’s Tower.' : 'The passage transports you across the tower.';
        return true;
      }
      if(timeStopped15(s.team))continue;
      if (id === 1006) raiseTowerDoor(w, tower, 246);
      if (id === 1098) for (const door of [221, 225]) raiseTowerDoor(w, tower, door);
      if (id === 1094) tower.floors[226] ??= 0;
      if (id === CAVE.line + 663) for (const bar of CAVE_BARS) tower.doors[bar]!.goal = 0;
    }
    if (sector !== 62) tower.caveEntryArmed = false;
  }
  if (w.walkover && s.door.height === s.door.goal) {
    const line = w.wad.lines[s.tower && (sector===74 || sector===228) ? 1008 : w.walkover.line]!;
    const a = w.wad.vertices[line.start]!, b = w.wad.vertices[line.end]!;
    // Test the accepted swept segment, including slides. A step ending exactly
    // on the trigger and the following step must count as a single crossing.
    if ((cross(a, b, from) < 0) !== (cross(a, b, to) < 0) && cross(from, to, a) * cross(from, to, b) <= 0) {
      s.door.goal = s.door.goal === w.door.closed ? w.door.open : w.door.closed;
      s.feedback = s.door.goal === w.door.open ? 'The two doors rise.' : 'The two doors descend.';
    }
  }
  if (!w.dialogs.length) return true;
  for (const line of w.wad.lines) {
    const mapping = w.dialogs.find((d) => d.special === line.special);
    if (!mapping || s.seen.includes(mapping.special)) continue;
    const a = w.wad.vertices[line.start]!,
      b = w.wad.vertices[line.end]!;
    const before = cross(a, b, from),
      after = cross(a, b, to);
    if (before !== after && before * after <= 0 && cross(from, to, a) * cross(from, to, b) <= 0) {
      s.seen.push(mapping.special);
      s.dialog = mapping.stringId;
      if (mapping.special === 212 && !m) {
        s.phase = 'ended';
        s.reason = 'combat-inputs-unqualified';
        s.held = idleAdventureInput();
        s.feedback =
          'The original combat tutorial begins here. Personal combat is not qualified in this exploration slice.';
      }
    }
  }
  return true;
}
function canMoveTowerFoe(w: AdventureWorld, s: AdventureState<unknown>, foe: TowerState['foes'][number], to: Point) {
  const floor=(id:number)=>s.tower!.floors[id]??w.wad.sectors[id]!.floor;
  const start = sectorAt(w, foe), end = sectorAt(w, to);
  if (start === undefined || end === undefined || Math.abs(floor(start) - floor(end)) > (w.expedition || w.palace ? OBSERVER.step : 0) ||
      ceiling(w,s,end) - floor(end) < OBSERVER.height ||
      (foe.hanging && w.wad.sectors[start]!.ceiling !== w.wad.sectors[end]!.ceiling) ||
      s.tower!.foes.some(g => g !== foe && g.hp && g.hanging === foe.hanging && Math.hypot(to.x - g.x, to.y - g.y) < 30)) return false;
  const actor = w.expedition || w.palace ? { ...s, position: { ...s.position, ...foe, sector:start, floor:floor(start) } } : s;
  return !contactLines(w,to).some(line => pointSegmentDistance(to, w.wad.vertices[line.start]!, w.wad.vertices[line.end]!) < 12 &&
    lineBlocked(w, actor, line));
}
export function stepAdventure<D>(prior: AdventureState<D>, w: AdventureWorld, m?: AdventureMotion) {
  if (prior.phase !== 'exploring') return prior;
  const s = copy(prior);
  s.tick++;
  if (s.tick >= (m?.ticks ?? (s.tower ? 72000 : 12000)) || s.inputs.length >= (m?.inputs ?? (s.tower ? 8192 : 2048))) {
    s.phase = 'ended';
    s.reason = 'review-limit';
    s.held = idleAdventureInput();
    return s;
  }
  if (s.tower) {
    advanceTower(w, s, adventureLineClear, canMoveTowerFoe);
    if (!s.tower.hp && !continueParty(s,w)) {s.phase='ended';s.reason='defeated';return s;}
  }
  s.door.height +=
    Math.sign(s.door.goal - s.door.height) *
    Math.min(Math.abs(s.door.goal - s.door.height), w.door.rate);
  if (s.tower) {
    const ground = groundLevel(w, s), top = ceiling(w, s, s.position.sector);
    const hero=s.team&&activeHero(s), size=scale15(s.team);
    if (!s.tower.crouchHeld && top - s.position.floor >= OBSERVER.height*size) s.tower.crouching = false;
    const height = bodyHeight(s.tower.crouching)*size;
    const here=w.wad.sectors[s.position.sector]!;
    const water=hero&&hasEffect15(hero,'water walking')&&waterSector15(here);
    const hover=hero&&hovering15(hero);
    if(s.tower.flightTicks){
      const landing=hero&&hasEffect15(hero,'fly') && s.tower.flightTicks<=200;
      const vertical=s.tower.vertical??0;
      s.position.floor=Math.max(ground,Math.min(top-height,s.position.floor+
        (landing?Math.min(-1,4*vertical,-(s.position.floor-ground)/s.tower.flightTicks):4*vertical)));
      if(!--s.tower.flightTicks)s.tower.vertical=0;
    } else if((hover||water)&&s.tower.velocity<=0){
      const surface=water?Math.max(ground,s.position.floor):ground+6;
      s.position.floor=Math.max(ground,Math.min(top-height,surface));
      s.tower.velocity=0;
    } else s.position.floor = stepGravity(s.tower, s.position.floor, ground, top - height,hero&&slowFall15(hero));
    if (s.position.floor > ground || s.tower.flightTicks || hover || hero&&hasEffect15(hero,'water walking'))
      m = { ceilings: {}, feet: s.position.floor, height, airborne: true, ticks: 72000, inputs: 8192 };
  }
  s.position.yaw = (s.position.yaw + s.held.turn * 45 + 3600) % 3600;
  s.position.pitch = Math.max(-700, Math.min(700, s.position.pitch + s.held.pitch * 30));
  const yaw = (s.position.yaw * Math.PI) / 1800,
    norm = Math.max(1, Math.hypot(s.held.forward, s.held.strafe));
  const boost=s.team?.members[s.team.active]?.effects;
  const actor=s.team&&activeHero(s);
  const jump=actor&&s.tower?.velocity&&!hasEffect15(actor,'striding')?jumpFactor15(actor):1;
  const pace=actor&&hovering15(actor)?1:jump*(boost?.some(e=>e.name==='speed')?2:boost?.some(e=>['haste','striding'].includes(e.name))?1.5:1)*(s.held.run?2:1);
  const rate=OBSERVER.speed*pace*(m?.speedMultiplier??1)*EXPLORATION_TICK_MS/1000/norm;
  const dx = (Math.cos(yaw) * s.held.forward + Math.sin(yaw) * s.held.strafe) * rate,
    dy = (Math.sin(yaw) * s.held.forward - Math.cos(yaw) * s.held.strafe) * rate;
  const pieces = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (OBSERVER.radius*(m?.scale??scale15(s.team)) / 2)));
  for (let i = 0; i < pieces && s.phase === 'exploring'; i++)
    if (dx || dy) {
      const x = Math.round((s.position.x + dx / pieces) * 1e6) / 1e6,
        y = Math.round((s.position.y + dy / pieces) * 1e6) / 1e6;
      if (
        !tryMove(s, w, { x, y }, m) &&
        !tryMove(s, w, { x, y: s.position.y }, m) &&
        !tryMove(s, w, { x: s.position.x, y }, m)
      )
        s.feedback =
          s.seaward?'Passage blocked. Check the gate, footing or headroom.':'Movement blocked by original wall, closed door, headroom, step or unsupported hazard.';
      // An airborne crossing ends the sweep. Its old feet height cannot
      // carry over into a lower destination (Elfwash's flooded passage).
      if (m?.airborne && w.expedition && Math.hypot(s.position.x-x,s.position.y-y)>60) break;
    }
  if (s.team) advanceParty(s, w, prior.position, prior.team?.active, prior.tower?.velocity);
  if (s.seaward) observeHarbour(s);
  if (s.tower && /^(Lava|Acid) burns you\./.test(s.feedback)) {
    const here = w.wad.sectors[s.position.sector]!;
    if (s.position.floor !== groundLevel(w,s) || ![62,66].includes(here.special))
      s.feedback = 'You have left the burning ground.';
  }
  const mapped = prior.mapped ?? [prior.position.sector];
  s.mapped = mapped.includes(s.position.sector) ? mapped : [...mapped, s.position.sector];
  return s;
}
export const adventureReplay = z.strictObject({
  version: z.literal(1),
  descriptor: adventureDescriptor,
  tick: z.number().int().min(0).max(12000),
  inputs: z
    .array(z.strictObject({ tick: z.number().int().min(0).max(12000), command: adventureCommand }))
    .max(2048),
});
export const exportAdventure = (s: AdventureState) =>
  structuredClone({
    version: 1 as const,
    descriptor: s.descriptor,
    tick: s.tick,
    inputs: s.inputs,
  });
export function replayAdventure(input: unknown, w: AdventureWorld) {
  const r = adventureReplay.parse(input);
  let s = createAdventure(w, r.descriptor);
  for (const e of r.inputs) {
    if (e.tick < s.tick || e.tick > r.tick) throw Error('Invalid Adventure chronology');
    while (s.tick < e.tick) {
      const n = stepAdventure(s, w);
      if (n === s) throw Error('Input follows completed exploration');
      s = n;
    }
    const issued = issueAdventure(s, w, e.command);
    if (!issued.result.ok) throw Error(issued.result.reason);
    s = issued.state;
  }
  while (s.tick < r.tick) {
    const n = stepAdventure(s, w);
    if (n === s) throw Error('Replay exceeds completed exploration');
    s = n;
  }
  return s;
}
export function adventureResult(s: AdventureState) {
  if (s.phase !== 'ended') return;
  return {
    version: 1 as const,
    contract: ADVENTURE_CONTRACT,
    id: s.descriptor.id,
    world: s.descriptor.world,
    tick: s.tick,
    reason: s.reason!,
    position: { ...s.position },
    seen: [...s.seen],
    rng: s.rng,
    returnAuthority: 'none' as const,
    campaignEffects: [] as never[],
    party: [] as never[],
    replayDigest: overlayFingerprint(exportAdventure(s)),
  };
}
/** Inspection result only: no campaign command accepts this type or its empty effect list. */
export function validateAdventureResult(input: unknown, replay: unknown, w: AdventureWorld) {
  const result = adventureResult(replayAdventure(replay, w));
  if (!result || !sameJSONForm(input, result))
    throw Error('Adventure result does not match replay');
  return result;
}
