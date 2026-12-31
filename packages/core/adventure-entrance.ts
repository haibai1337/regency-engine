import { levels, needsBspRings, bySite, playableSites as expeditions, seaward, isExpedition, type Expedition } from './adventure-expeditions';
import { initialHarbour } from './seaward';
import { createParty, partyResult } from './adventure-party';
import { partyMembers, PARTY_LIMIT } from './adventure-participant-state';
/** Source worlds and replay contracts. The Court owns admission and result consumption. */
import { z } from 'zod';
import { freezeData } from './immutable-data';
import { qualifiedAdventureParticipantSchema, validateAdventureParticipant, admissionHPPolicySchema, type AdmissionHPPolicy, type AdventureParticipant } from './adventure-participant-state';
import { overlayFingerprint, sameJSONForm } from './overlay-fingerprint';
import { sectorRings } from '../import-tools/battlefield';
import { startTower } from './adventure-malentor';
import { PALACE_SOURCES, PALACE_QUEST, palaceGeometry, MALENTOR_PRESENTED_SECTORS, MALENTOR_WALK_SECTORS, TOWER_SECTORS, joinAdventureMaps, joinMalentorMaps, CAVE_WAD_SHA, CAVE_SCN_SHA, type AdventureSpace,
  type AdventurePack, type decodePalaceScene, type decodeMalentorScene } from '../import-tools/adventure';
import { adventureCommand, towerCommand, idleAdventureInput, issueAdventure, stepAdventure, sectorAt,
  type AdventureWorld, type AdventureState } from './adventure-exploration';

export const MALENTOR_WAD_SHA = '0e1f6790e67f100feac627ad101443b4d35bdf3bbc2c58ee79cc452da3872dda';
export const MALENTOR_SCN_SHA = 'bc47337075492360e31f7db4ea53d080c05132e172e33d88a6f7993c83144dbd';
export const MALENTOR_CONTRACT = 'DOOM_MW-entrance-v1';
export { MALENTOR_PRESENTED_SECTORS, MALENTOR_WALK_SECTORS };
export function createMalentorWorld(input: AdventureSpace & { pack: AdventurePack; scene: ReturnType<typeof decodeMalentorScene>; cave?: AdventureSpace }, expedition = false): AdventureWorld {
  const { wad, cells, pack, scene, cave } = input;
  if (pack.sceneId !== 'DOOM_MW' || pack.slice !== MALENTOR_CONTRACT ||
    pack.resources['WADS/DOOM_MW.WAD']?.sha256 !== MALENTOR_WAD_SHA ||
    pack.resources['SCENES/DOOM_MW.SCN']?.sha256 !== MALENTOR_SCN_SHA ||
    wad.sectors.length !== 340 || wad.lines.length !== 1753 || wad.things.length !== 209 ||
    cells.length !== 935 || scene.wad.toUpperCase() !== 'DOOM_MW.WAD')
    throw Error('Unqualified Malentor source geometry');
  const spawn = wad.things.find(t => t.type === 1);
  if (!spawn || wad.things.filter(t => t.type === 1).length !== 1 || spawn.id !== 0 ||
    spawn.offset !== 12 || spawn.x !== -2816 || spawn.y !== -3872 || spawn.angle !== 45 ||
    MALENTOR_PRESENTED_SECTORS.some(id => wad.sectors[id]!.special !== 0))
    throw Error('Unqualified Malentor start or entrance sectors');
  // The self-referencing line in the lower room operates the two tag-505 ceilings.
  // Do not infer the meaning of any other walkover, teleport or SCN exit.
  const trigger = wad.lines[1083]!, doors = wad.sectors.filter(s => s.tag === trigger.tag);
  if (trigger.special !== 4 || trigger.tag !== 505 ||
    [trigger.front, trigger.back].some(i => wad.sides[i]?.sector !== 55) ||
    doors.length !== 2 || doors.some((d, i) => d.id !== 67 + i || d.floor !== 176 || d.ceiling !== d.floor) ||
    [55, 69, 70].some(id => wad.sectors[id]!.ceiling !== 304))
    throw Error('Unqualified Malentor walkover or paired door sectors.');
  if (expedition && (pack.resources['SCENES/ID121.AVA']?.sha256 !== '590e3ec66259e80dfff2ed243ce90342cba244ac2ecff19c88cb6585f509b041' ||
    pack.resources['SCENES/ID15.AVA']?.sha256 !== 'e1e0d90dae387cac152711e784014c70780bad4146f24e12fda89c0fcac3b113' ||
    wad.things[44]!.type !== scene.questType || wad.lines[1008]!.tag !== 505 ||
    !cave || pack.resources['WADS/DOOM2MW.WAD']?.sha256 !== CAVE_WAD_SHA ||
    pack.resources['SCENES/DOOM2MW.SCN']?.sha256 !== CAVE_SCN_SHA)) throw Error('Unqualified Malentor quest sources.');
  const space = expedition && cave ? joinMalentorMaps(input, cave) : { wad, cells };
  const data = { ...space, ...(expedition ? {tower:true} : {}),
    qualifiedSectors: [...(expedition ? TOWER_SECTORS : MALENTOR_WALK_SECTORS)],
    regions: (expedition ? TOWER_SECTORS : MALENTOR_PRESENTED_SECTORS).map(sector => ({ sector, rings: sectorRings(space.wad, sector, expedition) })),
    dialogs: [], opening: 0,
    spawn: { id: spawn.id, x: spawn.x, y: spawn.y, angle: spawn.angle },
    walkover: { line: trigger.id, linkedSector: doors[1]!.id },
    door: { sector: doors[0]!.id, lines: [] as number[], closed: doors[0]!.ceiling,
      open: wad.sectors[55]!.ceiling - 10, rate: 6 } };
  return freezeData({ ...data, fingerprint: overlayFingerprint(JSON.parse(JSON.stringify(data))) });
}
export function createPalaceWorld(input: AdventureSpace & {pack: AdventurePack; scene: ReturnType<typeof decodePalaceScene>}): AdventureWorld {
  const { pack, scene, cells } = input;
  if (pack.sceneId !== 'NOWEL_KW' || pack.slice !== 'NOWEL_KW-v1' ||
      Object.entries(PALACE_SOURCES).some(([id, sha]) => pack.resources[id]?.sha256 !== sha) ||
      scene.wad.toUpperCase() !== 'NOWEL_KW.WAD' || cells.length !== 1603 ||
      scene.questType !== PALACE_QUEST.type || input.wad.things[PALACE_QUEST.thing]?.type !== scene.questType)
    throw Error('Unqualified Rose Palace expedition.');
  const wad = palaceGeometry(input.wad), spawn = wad.things[0]!;
  if (spawn.type !== 1 || spawn.x !== -372 || spawn.y !== -1538 || spawn.angle !== 90 ||
      wad.things[243]?.type !== 320 || wad.things.filter(t => t.type === scene.questType).length !== 1)
    throw Error('Unexpected palace start, key or objective.');
  const data = { wad, cells, tower: true, palace: true, qualifiedSectors: wad.sectors.map(s => s.id),
    regions: wad.sectors.map(({id:sector}) => ({sector, rings:sectorRings(wad, sector, true)})),
    dialogs: [], opening: 0, spawn: {id:spawn.id,x:spawn.x,y:spawn.y,angle:spawn.angle},
    door: {sector:461,lines:[1883,1886],closed:128,open:246,rate:6} };
  return freezeData({ ...data, fingerprint: overlayFingerprint(JSON.parse(JSON.stringify(data))) });
}
export function createExpeditionWorld(input: AdventureSpace & {pack:AdventurePack;scene:{wad:string;questType:number};other?:AdventureSpace}): AdventureWorld {
  const {pack,scene,other}=input, key=pack.sceneId;
  if (!isExpedition(key)) throw Error('Unknown expedition.');
  const level=levels[key];
  if (!!other!==!!level || level && (level.sector!==input.wad.sectors.length || level.line!==input.wad.lines.length || level.thing!==input.wad.things.length))
    throw Error('Wrong expedition level layout.');
  const source = level && other ? joinAdventureMaps(input,other,level.offset) : input;
  const { cells } = source;
  let wad = source.wad;
  if (key === 'FELLP_KW') {
    // The isolated coin pile is outside every floor. Restore the original
    // placement ID beside chest 400 and the other piles 401, 403–407.
    const pile = wad.things[402];
    if (pile?.type !== 229 || pile.x !== 1312 || pile.y !== 2520 || pile.offset !== 4032)
      throw Error('Unexpected Kal-Saitharak coin source.');
    const things = wad.things.slice();
    things[402] = { ...pile, x:520, y:-1024 };
    wad = { ...wad, things };
  }
  if (level) for(const [from,to] of level.links) {
    const gate=wad.lines[from]!, arrival=wad.lines[to]!;
    if(gate.special!==11 || arrival.special!==0 || !gate.tag || gate.tag!==arrival.tag ||
       (from<level.line)===(to<level.line) || !level.exits[from<level.line?0:1]!.includes(gate.tag))
      throw Error('Wrong inter-level crossing.');
  }
  const site=expeditions[key], spawn=input.wad.things.find(t=>t.type===1);
  if (pack.slice!==key+'-v1' || Object.entries(site.sources).some(([id,sha])=>pack.resources[id]?.sha256!==sha) ||
    scene.wad.toUpperCase()!==key+'.WAD' || scene.questType!==site.quest.type ||
    wad.things[site.quest.thing]?.type!==scene.questType || wad.things.filter(t=>t.type===scene.questType).length!==1 ||
    !spawn || input.wad.things.filter(t=>t.type===1).length!==1)
    throw Error('Unqualified expedition sources '+key);
  const sector=site.doors[0] ?? -1, closed=wad.sectors[sector]?.floor ?? 0;
  const data={wad,cells,tower:true,expedition:key,qualifiedSectors:wad.sectors.map(s=>s.id),
    regions:wad.sectors.map(({id:sector})=>({sector,rings:needsBspRings(key,sector) ? cells.filter(c=>c.sector===sector).map(c=>c.points) : sectorRings(wad,sector,true)})),
    dialogs:[],opening:0,spawn:{id:spawn.id,x:spawn.x,y:spawn.y,angle:spawn.angle},
    door:{sector,lines:[] as number[],closed,open:closed,rate:6}};
  return freezeData({...data,fingerprint:overlayFingerprint(JSON.parse(JSON.stringify(data)))});
}
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const entranceDescriptor = z.strictObject({
  version: z.literal(1), contract: z.literal(MALENTOR_CONTRACT),
  id: z.string().regex(/^DOOM_MW:[a-f0-9]{16}$/), world: hash,
  wad: z.literal(MALENTOR_WAD_SHA), scene: z.literal(MALENTOR_SCN_SHA),
  seed: z.literal(0x4d414c45), mode: z.literal('entrance-inspection'),
  siteId: z.literal('original-adventure-13'), party: z.tuple([]),
  returnAuthority: z.literal('none'),
});
export type EntranceDescriptor = z.infer<typeof entranceDescriptor>;
export type EntranceState = AdventureState<EntranceDescriptor>;
export function createEntrance(w: AdventureWorld, input?: unknown): EntranceState {
  const descriptor = entranceDescriptor.parse(input ?? { version: 1, contract: MALENTOR_CONTRACT,
    id: 'DOOM_MW:' + w.fingerprint.slice(0, 16), world: w.fingerprint,
    wad: MALENTOR_WAD_SHA, scene: MALENTOR_SCN_SHA, seed: 0x4d414c45,
    mode: 'entrance-inspection', siteId: 'original-adventure-13', party: [], returnAuthority: 'none' });
  if (!w.regions || descriptor.world !== w.fingerprint || descriptor.id !== 'DOOM_MW:' + w.fingerprint.slice(0, 16) || sectorAt(w, w.spawn) !== 56)
    throw Error('Entrance descriptor belongs to different source geometry');
  return { descriptor, tick: 0, rng: descriptor.seed,
    position: { x: w.spawn.x, y: w.spawn.y, sector: 56, floor: 272, yaw: w.spawn.angle * 10, pitch: 0 },
    held: idleAdventureInput(), door: { height: w.door.closed, goal: w.door.closed }, seen: [], dialog: 0,
    feedback: 'Follow the stairs down to the wooden hall. Cross the floor to operate the paired doors.',
    inputs: [], phase: 'exploring' };
}
export const entranceReplay = z.strictObject({ version: z.literal(1), descriptor: entranceDescriptor,
  tick: z.number().int().min(0).max(12000),
  inputs: z.array(z.strictObject({ tick: z.number().int().min(0).max(12000), command: adventureCommand })).max(2048) });
export const exportEntrance = (s: EntranceState) => structuredClone({ version: 1 as const, descriptor: s.descriptor, tick: s.tick, inputs: s.inputs });
export function replayEntrance(input: unknown, w: AdventureWorld) {
  const r = entranceReplay.parse(input);
  let s = createEntrance(w, r.descriptor);
  const advance = (tick: number) => {
    if (tick < s.tick || tick > r.tick) throw Error('Invalid entrance chronology');
    while (s.tick < tick) {
      const n = stepAdventure(s, w);
      if (n === s) throw Error('Replay exceeds completed entrance');
      s = n;
    }
  };
  for (const e of r.inputs) {
    advance(e.tick);
    const issued = issueAdventure(s, w, e.command);
    if (!issued.result.ok) throw Error(issued.result.reason);
    s = issued.state;
  }
  advance(r.tick);
  return s;
}
export function entranceResult(s: EntranceState) {
  if (s.phase !== 'ended') return;
  return { version: 1 as const, contract: MALENTOR_CONTRACT, id: s.descriptor.id, world: s.descriptor.world,
    tick: s.tick, reason: s.reason!, position: { ...s.position }, rng: s.rng,
    returnAuthority: 'none' as const, campaignEffects: [] as never[], party: [] as never[],
    replayDigest: overlayFingerprint(exportEntrance(s)) };
}
export function validateEntranceResult(input: unknown, replay: unknown, w: AdventureWorld) {
  const result = entranceResult(replayEntrance(replay, w));
  if (!result || !sameJSONForm(input, result)) throw Error('Entrance result does not match replay');
  return result;
}

/** Current saved-ruler contract; direct campaign-free inspection remains independent. */
const towerDescriptor = entranceDescriptor.omit({ version: true, contract: true,
  id: true, seed: true, mode: true, party: true }).extend({
  version: z.literal(3), contract: z.literal('DOOM_MW-ruler-entrance-v3'),
  id: z.string().regex(/^DOOM_MW-ruler:[a-f0-9]{16}$/),
  seed: z.number().int().min(0).max(0xffffffff), mode: z.literal('ruler-entrance'),
  hpPolicy: admissionHPPolicySchema,
  party: z.array(z.strictObject({ id: z.string(), participant: hash,
    hp: z.number().int().positive(), maximumHP: z.number().int().positive() })).min(1).max(PARTY_LIMIT),
});
const palaceDescriptor = towerDescriptor.extend({
  contract: z.literal('NOWEL_KW-ruler-entrance-v3'), siteId: z.literal('original-adventure-05'),
  id: z.string().regex(/^NOWEL_KW-ruler:[a-f0-9]{16}$/),
  wad: z.literal(PALACE_SOURCES['WADS/NOWEL_KW.WAD']),
  scene: z.literal(PALACE_SOURCES['SCENES/NOWEL_KW.SCN']),
});
function expeditionDescriptor<T extends Expedition>(key:T) {
  const site=expeditions[key], sources:Record<string,string>=site.sources;
  return towerDescriptor.extend({
    contract:z.literal(`${key}-ruler-entrance-v3` as const), siteId:z.literal(site.siteId),
    id:z.string().regex(new RegExp('^'+key+'-ruler:[a-f0-9]{16}$')),
    wad:z.literal(sources['WADS/'+key+'.WAD']!),scene:z.literal(sources['SCENES/'+key+'.SCN']!)
  });
}
const seawardDescriptor=towerDescriptor.omit({wad:true,scene:true}).extend({
  contract:z.literal('SEAWARD-ruler-entrance-v3'), siteId:z.literal(seaward.siteId),
  id:z.string().regex(/^SEAWARD-ruler:[a-f0-9]{16}$/), world:z.literal(seaward.world),
  route:z.literal('sea-to-seaward-v1'),
});
export const rulerEntranceDescriptor = z.discriminatedUnion('contract', [seawardDescriptor,towerDescriptor, expeditionDescriptor('ENDIE_MW'), expeditionDescriptor('BORD_KG'), expeditionDescriptor('BARRO_MW'), expeditionDescriptor('WINTE_XX'), expeditionDescriptor('SHADC_MW'), expeditionDescriptor('SHADG_TW'), expeditionDescriptor('SONNE_KW'), expeditionDescriptor('CALRI_KW'), expeditionDescriptor('ROURV_MW'), expeditionDescriptor('LOFTO_MW'), expeditionDescriptor('MOONS_KW'), expeditionDescriptor('HAES_KW'), expeditionDescriptor('BRAEM_MW'), expeditionDescriptor('AEREL_MW'), expeditionDescriptor('FALCOMW'), expeditionDescriptor('FELLP_KW'), expeditionDescriptor('RHOUB_KW'), expeditionDescriptor('SPIDFELL'), expeditionDescriptor('STORM_KW'), expeditionDescriptor('ILIEN_MW'), expeditionDescriptor('CAERL_KW'), expeditionDescriptor('ANSIE_TW'), expeditionDescriptor('BINDI_MW'), expeditionDescriptor('BLACK_PW'), palaceDescriptor]);
export type RulerEntranceState = AdventureState<z.infer<typeof rulerEntranceDescriptor>>;
export type VisitEntranceState = AdventureState<EntranceDescriptor | z.infer<typeof rulerEntranceDescriptor>>;
export function createRulerEntrance(w: AdventureWorld, input: AdventureParticipant,
  hpPolicy: AdmissionHPPolicy = 'recorded-current-v1'): RulerEntranceState {
  const p = qualifiedAdventureParticipantSchema.parse(validateAdventureParticipant(input));
  const initialize = hpPolicy === 'hd-first-admission-maximum-v1';
  if (p.origin !== 'live-campaign' || p.campaign === null || (initialize
    ? p.hpAuthority !== 'unrecorded' || p.currentHP !== null
    : p.hpAuthority !== 'character-editor' || p.currentHP === null || p.currentHP < 0))
    throw Error('The entrance requires a living leader and matching HP source.');
  const site=w.expedition && expeditions[w.expedition];
  const name = w.expedition ?? (w.palace ? 'NOWEL_KW' : 'DOOM_MW'), contract = name + '-ruler-entrance-v3';
  const identity = overlayFingerprint({ contract, world: w.fingerprint, participant: p.fingerprint, hpPolicy });
  const source:Record<string,string>=site && 'sources' in site ? site.sources : PALACE_SOURCES;
  const sector=site||w.palace ? sectorAt(w,w.spawn)! : 56;
  const start = site || w.palace ? {
    descriptor: { world:w.fingerprint, siteId:site?.siteId??'original-adventure-05', ...(name==='SEAWARD'?{route:'sea-to-seaward-v1'}:{wad:source['WADS/'+name+'.WAD'],
      scene:source['SCENES/'+name+'.SCN']}), returnAuthority:'none' },
    tick:0, position:{ x:w.spawn.x, y:w.spawn.y, sector, floor:w.wad.sectors[sector]!.floor, yaw:w.spawn.angle*10, pitch:0 },
    held:idleAdventureInput(), door:{height:w.door.closed,goal:w.door.closed}, seen:[], dialog:0,
    feedback:site ? ('rescue' in site?'Rescue ':'Recover ')+site.quest.name+' and return alive.' : 'Find the Stone Key in the west wing.', inputs:[], phase:'exploring' as const,
  } : createEntrance(w);
  const descriptor = rulerEntranceDescriptor.parse({ ...start.descriptor,
    version: 3, contract, id: name + '-ruler:' + identity.slice(0, 16),
    seed: parseInt(identity.slice(0, 8), 16), mode: 'ruler-entrance', hpPolicy,
    party: partyMembers(p).map(m=>({id:m.id,participant:m.fingerprint,hp:m.maximumHP,maximumHP:m.maximumHP})) });
  const visit: RulerEntranceState = { ...start, descriptor, rng: descriptor.seed };
  if (w.tower) {
    if(w.expedition==='SEAWARD'){visit.seaward=initialHarbour(); visit.feedback=seaward.guide;}
    visit.tower = startTower(w,visit,p,descriptor.party[0]!.hp);
    visit.team=createParty(p,visit,w);
    if (!site && !w.palace) visit.feedback = 'Seek the Hammer of Thunder. Follow the lower stair past the wooden hall.';
  }
  return visit;
}
const rulerReplay = entranceReplay.extend({ version: z.literal(3), descriptor: rulerEntranceDescriptor,
  tick: z.number().int().min(0).max(72000),
  inputs: z.array(z.strictObject({ tick: z.number().int().min(0).max(72000), command: towerCommand })).max(8192) });
export const createVisitEntrance = (w: AdventureWorld, p?: AdventureParticipant, hpPolicy?: AdmissionHPPolicy): VisitEntranceState =>
  p ? createRulerEntrance(w, p, hpPolicy) : createEntrance(w);
export const exportVisitEntrance = (s: VisitEntranceState) => structuredClone({
  version: s.descriptor.version, descriptor: s.descriptor, tick: s.tick, inputs: s.inputs,
});
export function replayVisitEntrance(input: unknown, w: AdventureWorld, p?: AdventureParticipant, hpPolicy?: AdmissionHPPolicy): VisitEntranceState {
  if (!p) return replayEntrance(input, w);
  const r = rulerReplay.parse(input);
  let s = createRulerEntrance(w, p, hpPolicy);
  if (!sameJSONForm(s.descriptor, r.descriptor)) throw Error('Ruler entrance replay has a foreign participant or HP policy.');
  const advance = (tick: number) => {
    if (tick < s.tick || tick > r.tick) throw Error('Invalid ruler entrance chronology');
    while (s.tick < tick) {
      const n = stepAdventure(s, w);
      if (n === s) throw Error('Replay exceeds completed ruler entrance');
      s = n;
    }
  };
  for (const e of r.inputs) {
    advance(e.tick);
    const issued = issueAdventure(s, w, e.command);
    if (!issued.result.ok) throw Error(issued.result.reason);
    s = issued.state;
  }
  advance(r.tick);
  return s;
}
export function visitEntranceResult(s: VisitEntranceState) {
  if (s.descriptor.version === 1) return entranceResult(s as EntranceState);
  if (s.phase !== 'ended') return;
  const tower = s.tower;
  const quest=bySite(s.descriptor.siteId)?.quest;
  const objective = quest ? {thing:quest.thing,type:quest.type} : s.descriptor.siteId === 'original-adventure-05' ? {thing:PALACE_QUEST.thing, type:PALACE_QUEST.type} : {thing:44,type:393};
  const success = tower && s.reason==='returned' && tower.hp>0 && (s.seaward ? !!s.seaward.result : tower.taken.includes(objective.thing));
  return { version: 3 as const, contract: s.descriptor.contract, id: s.descriptor.id, world: s.descriptor.world,
    tick: s.tick, reason: s.reason!, position: { ...s.position }, rng: s.rng,
    returnAuthority: 'none' as const, campaignEffects: [], party: s.team?partyResult(s.team):s.descriptor.party,
    ...(tower ? { outcome: success ? 'success' : tower.hp===0 ? 'defeat' : 'withdrawal',
      recovered: [...tower.taken], defeated: tower.foes.filter(g=>!g.hp).map(g=>g.thing),
      ...(success ? {completed:true, ...(s.seaward?{crossing:s.seaward.result}:{objective})} : {}) } : {}),
    replayDigest: overlayFingerprint(exportVisitEntrance(s)) };
}
export function validateVisitEntranceResult(input: unknown, replay: unknown, w: AdventureWorld, p?: AdventureParticipant, hpPolicy?: AdmissionHPPolicy) {
  const result = visitEntranceResult(replayVisitEntrance(replay, w, p, hpPolicy));
  if (!result || !sameJSONForm(input, result)) throw Error('Visit result does not match its participant-bound replay');
  return result;
}