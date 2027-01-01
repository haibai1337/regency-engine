import {
  decodeBattlefieldScene,
  decodeBattlefieldWad,
  type BattlefieldResource,
  type BattlefieldWad,
} from './battlefield.ts';
import { decodeSceneBsp, sceneCells, type SceneBsp } from './scene-space.ts';
import type { AdventureAdmissionCatalog } from '../core/adventure-admission.ts';
import type { ADVENTURE_DISCOVERY_PROOF } from '../core/adventure-discovery.ts';
export function decodeAdventureScene(bytes: Uint8Array) {
  const scene = decodeBattlefieldScene(bytes);
  if (scene.wad.toUpperCase() !== 'TUTOR.WAD' || scene.palette.toUpperCase() !== 'NOVA_D')
    throw Error('Only original TUTOR is qualified');
  const get = (name: string) => scene.sections.find((s) => s.name === name)?.lines ?? [];
  const values = get('DialogTriplines'),
    count = Number(values[0]);
  if (count !== 13 || values.length !== count + 1) throw Error('Invalid TUTOR dialogue count');
  const dialogs = values.slice(1).map((s) => {
    const v = s.split(/\s+/).map(Number);
    if (
      v.length !== 2 ||
      !v.every(Number.isSafeInteger) ||
      v[0]! < 201 ||
      v[0]! > 214 ||
      v[1]! < 1 ||
      v[1]! > 14
    )
      throw Error('Invalid TUTOR dialogue record');
    return { special: v[0]!, rawString: v[1]!, stringId: 3501 + v[1]! };
  });
  return {
    ...scene,
    unsupported: scene.sections
      .filter(
        (s) =>
          !['Version', 'Wad', 'Pallet', 'Panorama', 'OpeningDialog', 'DialogTriplines'].includes(
            s.name,
          ),
      )
      .map((s) => `SCN [${s.name}] is retained but not activated in this slice`),
    dialogs,
    opening: 3400 + Number(get('OpeningDialog')[0]),
    questType: Number(get('QuestThingType')[0]),
  };
}
// Original DOOM_MW sector IDs. Shared between material selection and the pinned
// world so every newly traversable floor has the same source art in both viewers.
export const MALENTOR_UP = [39, 5, 38, 4, 37, 3, 36];
export const MALENTOR_DOWN = [40, 41, 7, 42, 43, 44];
export const MALENTOR_WALK_SECTORS = [
  56, 329, 327, 161, 6, ...MALENTOR_UP, ...MALENTOR_DOWN, 55, 67, 68, 69, 70,
];
export const MALENTOR_PRESENTED_SECTORS = [...MALENTOR_WALK_SECTORS, 326, 328];
export const MALENTOR_LIMITS = [47, 123, 149, 278, 280];
// The observer keeps the smaller entrance. Only the Court route opens the tower.
// Both CD maps use disjoint original XY ranges. Keep their source coordinates
// and offsets. The flattened arrays give each scene its own range of runtime IDs.
export const CAVE = { sector: 340, line: 1753, thing: 209 } as const;
export const TOWER_SECTORS = Array.from({ length: CAVE.sector + 100 }, (_, id) => id);
export const CAVE_BARS = [95, 96, 97, 98, 99].map(id => CAVE.sector + id);
export const TOWER_DOORS = [102, 159, 168, 169, 175, 179, 183, 185, 191, 205, 221, 223, 225, 246,
  272, 297, 313, 334, 335, 338, 339, ...[77, 83, 84].map(id => CAVE.sector + id), ...CAVE_BARS];
export const TOWER_LIFTS = [149, 150, 151, 152, 153, 154, 155];
export const CAVE_WAD_SHA = '7e5eff1e8ccd4299186c327dc9af40f42a95fca9bada3f843c48f7edd9d9b26d';
export const CAVE_SCN_SHA = '165eaa969caf29a626195817f828821801293e0ee4ea90c43cba160254619e11';
export function checkCaveScene(bytes: Uint8Array) {
  const scene = decodeBattlefieldScene(bytes);
  const get = (name: string) => scene.sections.find(s => s.name === name)?.lines.join(' ').replace(/\s+/g,' ');
  if (scene.wad.toUpperCase() !== 'DOOM2MW.WAD' || scene.palette.toUpperCase() !== 'NOVA_D' ||
      get('QuestThingType') !== '393' || get('Exit') !== '1 513 doom_mw') throw Error('Unqualified Malentor cave scene.');
  return scene;
}

export function joinMalentorMaps(tower: AdventureSpace, cave: AdventureSpace) {
  const a = tower.wad, b = cave.wad;
  if (a.sectors.length !== CAVE.sector || a.lines.length !== CAVE.line || a.things.length !== CAVE.thing ||
    b.sectors.length !== 100 || b.lines.length !== 664 || b.things.length !== 213 ||
    b.things[177]?.type !== 130 || b.lines[5]?.tag !== 512 || a.lines[212]?.special !== 11 ||
    a.lines[212].tag !== 512 || a.vertices.some(v => v.x < -4000) || b.vertices.some(v => v.x > -9000))
    throw Error('Unexpected Malentor scene layout.');
  return joinAdventureMaps(tower,cave,0);
}

/** Keep source offsets and local order. Separate overlapping XY domains by a
 * reversible translation. No scaling, new geometry or mutable scene copies. */
export function joinAdventureMaps(tower:AdventureSpace,cave:AdventureSpace,dx:number) {
  const a=tower.wad, b=cave.wad;
  const base={sector:a.sectors.length,line:a.lines.length,thing:a.things.length};
  const shifted = <T extends {x:number}>(v:T) => dx ? {...v,x:v.x+dx} : v;
  const wad = {
    ...a, caveDirectory: { offset: b.directoryOffset, lumps: b.lumps },
    vertices: [...a.vertices, ...b.vertices.map(v => ({...shifted(v), id: v.id + a.vertices.length}))],
    sectors: [...a.sectors, ...b.sectors.map(s => ({...s, id: s.id + base.sector}))],
    sides: [...a.sides, ...b.sides.map(s => ({...s, id: s.id + a.sides.length, sector: s.sector + base.sector}))],
    lines: [...a.lines, ...b.lines.map(l => ({...l, id: l.id + base.line,
      start: l.start + a.vertices.length, end: l.end + a.vertices.length,
      front: l.front + a.sides.length, back: l.back === 65535 ? 65535 : l.back + a.sides.length}))],
    things: [...a.things, ...b.things.map(t => ({...shifted(t), id: t.id + base.thing}))],
    textures: [...new Set([...a.textures, ...b.textures])],
  };
  const cells = [...tower.cells, ...cave.cells.map(c => ({ ...c, id: c.id + tower.cells.length, sector: c.sector + base.sector, points:c.points.map(shifted) }))];
  return { wad, cells };
}

/** Selected normal-scene inspection; absent tutorial strings are not synthesized. */
export function decodeMalentorScene(bytes: Uint8Array) {
  const scene = decodeBattlefieldScene(bytes);
  const get = (name: string) => scene.sections.find(s => s.name === name)?.lines ?? [];
  if (scene.wad.toUpperCase() !== 'DOOM_MW.WAD' || scene.palette.toUpperCase() !== 'NOVA_D' ||
    get('QuestThingType').join(' ') !== '393' || get('Exit').join(' ').replace(/\s+/g, ' ') !== '1 512 doom2mw' ||
    scene.sections.some(s => ['OpeningDialog', 'DialogTriplines'].includes(s.name)))
    throw Error('Unqualified Malentor entrance scene');
  return { ...scene, dialogs: [] as { special: number; rawString: number; stringId: number }[],
    opening: 0, questType: 393,
    unsupported: scene.sections.filter(s => !['Version', 'Wad', 'Pallet', 'Panorama'].includes(s.name))
      .map(s => `SCN [${s.name}] is retained but not activated in this slice`) };
}
export const PALACE_SOURCES = {
  'WADS/NOWEL_KW.WAD': 'd53ce257dcb10425fc71be64538bf23c8dc7ccac78949a9ed14575b6ecad1512',
  'SCENES/NOWEL_KW.SCN': '01a74392b10de9877074d0c75d1cbf4b00868004a6c0e8275e54e0bcf1866a7b',
  'TEXT/NOWEL_KW.ADV': '232a40bbd4e3d4e4ae9cec0fd766b1ba8cfcfcf21cedae7711037e16e11de00a',
  'TEXT/NOWEL_KW.TXT': 'a78390b7e862a735739d647fce240f3b0e329f983cd88c60f2d05de118c387e7',
  'SCENES/ID65.AVA': '4f1148d6509150d51316dafa33f750de3d56332f0a8822a5991c6edbf41ed04d',
  'SCENES/ID83.AVA': 'd0cc86839d11cd017b5c1596e7d431566bbb74a21c03a97311b67d4bbb302443',
  'SCENES/ID117.AVA': '466f1bc643ebf2ede449867088260829ebffa47d9008cd12b79f7715f2e60f39',
} as const;
export const PALACE_ACTORS = [65, 83, 117];
export const PALACE_QUEST = { thing: 241, type: 390, name: "Danica's Crystal of Scrying" } as const;
export const PALACE_DOORS = [461,463,465,467,469,471,473,475,477,479,481,484,486,489,490,494,498,680,691,692,693,694,695,697];
// 698 already has full clearance in the WAD. Preserve that opening.
export function decodePalaceScene(bytes: Uint8Array) {
  const scene = decodeBattlefieldScene(bytes);
  if (scene.wad.toUpperCase() !== 'NOWEL_KW.WAD' || scene.palette.toUpperCase() !== 'NOVA_D' ||
      scene.sections.find(s => s.name === 'QuestThingType')?.lines.join(' ') !== '390' ||
      scene.sections.some(s => ['Exit', 'OpeningDialog', 'DialogTriplines'].includes(s.name)))
    throw Error('Unexpected Rose Palace scene.');
  return { ...scene, dialogs: [] as { special: number; rawString: number; stringId: number }[],
    opening: 0, questType: 390, unsupported: ['Original music and ambient cues are retained as scene references.'] };
}

/** Close the single missing grass terrace edge between the two unmatched endpoints.
 * Retain the source lump counts, IDs and offsets. -1 identifies this HD edge only. */
export function palaceGeometry(wad: BattlefieldWad) {
  const adjacent = wad.lines[903]!;
  if (wad.lines.length !== 2961 || wad.sectors.length !== 729 || wad.things.length !== 311 ||
      adjacent.end !== 680 || wad.lines[963]?.start !== 737 ||
      wad.sides[adjacent.front]?.sector !== 220 || wad.sides[adjacent.back]?.sector !== 194)
    throw Error('Unexpected Rose Palace garden boundary.');
  return { ...wad, lines: [...wad.lines, { ...adjacent, id: wad.lines.length, offset: -1, start: 680, end: 737 }] };
}
import { levels, expeditions, type Expedition } from '../core/adventure-expeditions.ts';
export function decodeExpeditionScene(bytes: Uint8Array, key: Expedition, secondary=false) {
  const scene = decodeBattlefieldScene(bytes);
  const questType = expeditions[key].quest.type;
  const pair=levels[key], target=secondary?key:pair?.second, ids=pair?.exits[secondary?1:0];
  const expected=ids ? [ids.length,...ids.flatMap(id=>[id,target])].join(' ').toUpperCase() : '';
  const exits=scene.sections.filter(s=>s.name==='Exit');
  if (exits.length !== (ids ? 1 : 0) || (exits[0]?.lines.join(' ').trim().replace(/\s+/g,' ').toUpperCase() ?? '')!==expected ||
      scene.wad.toUpperCase() !== (secondary?pair?.second:key) + '.WAD' || scene.palette.toUpperCase() !== 'NOVA_D' ||
      scene.sections.find(s => s.name === 'QuestThingType')?.lines.join(' ') !== String(questType) ||
      scene.sections.some(s => ['OpeningDialog','DialogTriplines'].includes(s.name)))
    throw Error('Unexpected expedition scene ' + key);
  return {...scene, questType, dialogs: [] as { special:number;rawString:number;stringId:number }[], opening:0,
    unsupported:['Original music and ambient cues are retained as scene references.']};
}
export interface AdventurePack {
  version: 1;
  sceneId: 'TUTOR' | 'DOOM_MW' | 'NOWEL_KW' | Expedition;
  slice: 'TUTOR-entrance-v1' | 'DOOM_MW-entrance-v1' | 'NOWEL_KW-v1' | `${Expedition}-v1`;
  fingerprint: string;
  resources: Record<string, BattlefieldResource>;
  scenery: Record<number, string>;
  animations: Record<number, Record<string, string>>;
  dialogs: { id: number; offset: number; text: string }[];
  unsupported: string[];
  admission?: AdventureAdmissionCatalog;
  discovery?: typeof ADVENTURE_DISCOVERY_PROOF;
  /** Optional presentation selection. Never participates in a dungeon/replay fingerprint. */
  playerVisual?: {
    version: 1;
    character: 'anuire-regent-001';
    avatar: 'SCENES/ID1028.AVA';
    type: 100;
    stand: Record<string, string>;
    walk: Record<string, string>;
    crouch: Record<string, string>;
    resources: string[];
  };
  encounter?: {
    character: 'anuire-regent-001';
    avatar: string;
    enemy: string;
    rules: string;
    attack: Record<string, string>;
    expire: string;
    dead: string;
    resources: string[];
  };
}
export interface AdventureSpace {
  wad: BattlefieldWad;
  bsp: SceneBsp;
  cells: { id: number; sector: number; points: { x: number; y: number }[] }[];
}
export function decodeCaveSpace(wadBytes: Uint8Array, sceneBytes: Uint8Array) {
  const scene = checkCaveScene(sceneBytes);
  const wad = decodeBattlefieldWad(wadBytes), bsp = decodeSceneBsp(wad, wadBytes);
  return { wad, bsp, cells: sceneCells(wad, bsp), scene };
}
