import {
  decodeBattlefieldWad,
  decodeBattlefieldScene,
  type BattlefieldPack,
  type BattlefieldResource,
  type BattlefieldSceneId,
} from '../import-tools/battlefield';
import { decodeIndexedBitmap } from '../import-tools/resources';
import { decodeFlc } from '../import-tools/flc';
import { spriteMarker, indexedRgba } from '../import-tools/sprite-pixels';
import { validateArcherTrial, archerTrialCell } from '../import-tools/battlefield-hd';
import {
  decodeAdventureScene,
  decodeCaveSpace,
  decodeExpeditionScene, decodePalaceScene,
  decodeMalentorScene,
  type AdventurePack,
} from '../import-tools/adventure';
import { decodeSceneBsp, sceneCells } from '../import-tools/scene-space';
import { decodeStrings } from '../import-tools/strings';
import { decodeAdventureAvatar, decodeGoblinHelp } from '../import-tools/adventure-personal';
import { CARD_SHA256 } from '../core/tactical-combat';

/** Narrow policy activation: reuse the imported manifest/resource route, without loading art. */
export async function loadBattlefieldCards(signal: AbortSignal) {
  const response = await fetch('/original/battlefield/manifest.json', { signal });
  if (!response.ok)
    throw Error('Original battlefield pack is unavailable. Auto-resolution remains available.');
  const pack = (await response.json()) as BattlefieldPack;
  return readBattlefieldCards(pack, signal);
}

async function readBattlefieldCards(pack: BattlefieldPack, signal: AbortSignal) {
  const resource = pack.resources[pack.combat?.cards ?? ''];
  if (pack.version !== 1 || pack.sceneId !== 'BATLP0' || resource?.sha256 !== CARD_SHA256)
    throw Error('Unqualified combat cards.');
  if (
    !/^raw\/[\w/.]+$/.test(resource.file) ||
    resource.file.includes('..') ||
    resource.bytes !== 693
  )
    throw Error('Unsafe combat-card resource.');
  const data = await fetch('/original/battlefield/' + resource.file, { signal });
  if (!data.ok) throw Error('Original combat cards are unavailable.');
  const bytes = new Uint8Array(await data.arrayBuffer());
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  if (bytes.length !== 693 || hash !== CARD_SHA256) throw Error('Combat-card hash mismatch.');
  return Array.from(bytes);
}

export type SceneImage = ReturnType<typeof indexedRgba> & {
  scale: number;
  pivot: number;
  baseline?: number;
  /** Visual-only material sampling; native terrain UVs and geometry stay immutable. */
  uvRepeat?: number[];
};
export interface SpriteSequence {
  id: string;
  frames: SceneImage[];
  frameMs: number;
}

/** Optional enhanced asset on the existing /original route; original sequences stay immutable. */
export async function loadArcherTrial(signal: AbortSignal, art: BattlefieldArt) {
  const start = performance.now(),
    original = art.sequences.get('LOWRES/A_BOW2A5.FLC')!;
  const trial = validateArcherTrial(art.pack, original.frames.length, original.frameMs);
  const response = await fetch('/original/enhanced/' + trial.file, { signal });
  if (!response.ok) throw Error('Archer candidate is unavailable; original art remains available.');
  const bytes = await response.arrayBuffer();
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  if (bytes.byteLength !== trial.bytes || digest !== trial.sha256)
    throw Error('Archer candidate length/hash mismatch');
  const decoding = performance.now();
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), {
    premultiplyAlpha: 'none',
  });
  try {
    if (bitmap.width !== trial.sheetSize[0] || bitmap.height !== trial.sheetSize[1])
      throw Error('Archer candidate dimensions mismatch');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = trial.outputSize;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const frames = Array.from({ length: trial.frames }, (_, i): SceneImage => {
      const cell = archerTrialCell(i);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        bitmap,
        cell.x,
        cell.y,
        cell.width,
        cell.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const rgba = new Uint8Array(context.getImageData(0, 0, canvas.width, canvas.height).data);
      return {
        width: canvas.width,
        height: canvas.height,
        rgba,
        scale: trial.scale,
        pivot: trial.pivot,
        baseline: cell.baseline,
      };
    });
    if (signal.aborted) throw new DOMException('Review closed', 'AbortError');
    return {
      sequence: { id: trial.sourceId, frameMs: original.frameMs, frames },
      sourceBytes: bytes.byteLength,
      decodedBytes: frames.reduce((n, f) => n + f.rgba.byteLength, 0),
      loadMs: performance.now() - start,
      decodeMs: performance.now() - decoding,
    };
  } finally {
    bitmap.close();
  }
}
export interface BattlefieldArt {
  pack: BattlefieldPack;
  wad: ReturnType<typeof decodeBattlefieldWad>;
  scene: ReturnType<typeof decodeBattlefieldScene>;
  images: Map<string, SceneImage>;
  sequences: Map<string, SpriteSequence>;
  loadMs: number;
  decodeMs: number;
  sourceBytes: number;
  decodedBytes: number;
  combatCards?: number[];
  cells?: ReturnType<typeof sceneCells>;
}

/** The same /original route and original decoders; all work is scoped to a viewer lifetime. */
export async function loadBattlefieldArt(
  signal: AbortSignal,
  existing?: BattlefieldArt,
  combat = false,
  mixed = false,
  selected: BattlefieldSceneId = 'BATLP0',
  campaignField = false,
): Promise<BattlefieldArt> {
  const start = performance.now();
  const response = existing
    ? undefined
    : await fetch('/original/battlefield/manifest.json', { signal });
  if (!existing && !response?.ok)
    throw Error(import.meta.env.MODE === 'engine' ? 'BATLP0 resources are missing.' :
      'BATLP0 resources are missing. Run npm run assets:import.');
  const originalPack = existing?.pack ?? ((await response!.json()) as BattlefieldPack);
  if (
    originalPack.version !== 1 ||
    (!existing && originalPack.sceneId !== 'BATLP0') ||
    Object.keys(originalPack.resources).length > 512
  )
    throw Error('Unsupported battlefield pack');
  const environment = originalPack.environments?.[selected];
  if (!existing && selected !== 'BATLP0' && !environment)
    throw Error('Original environment not imported.');
  const ids =
    environment &&
    new Set([
      ...environment.resources,
      ...(campaignField ? [] : originalPack.actors.flatMap((actor) => Object.values(actor.views))),
      ...(selected === 'BATLP0'
        ? [
            ...Object.values(originalPack.movement?.stand ?? {}),
            ...Object.values(originalPack.movement?.march ?? {}),
            ...Object.values(originalPack.combat ?? {}),
            ...Object.values(originalPack.mixedCombat ?? {}).flatMap((a) => [
              ...Object.values(a.stand),
              ...Object.values(a.march),
              ...Object.values(a.attack),
              a.expire,
              a.dead,
            ]),
          ]
        : []),
    ]);
  const pack =
    existing?.pack ??
    (environment
      ? {
          ...originalPack,
          sceneId: selected,
          scenery: environment.scenery,
          resources: Object.fromEntries(
            Object.entries(originalPack.resources).filter(([id]) => ids!.has(id)),
          ),
        }
      : originalPack);
  const extra = new Set(
    pack.movement
      ? [...Object.values(pack.movement.stand), ...Object.values(pack.movement.march)]
      : [],
  );
  const combatIds = new Set(pack.combat ? Object.values(pack.combat) : []);
  const mixedIds = new Set(
    Object.values(pack.mixedCombat ?? {})
      .filter((p) => p.nativeType !== 628)
      .flatMap((p) => [
        ...Object.values(p.stand),
        ...Object.values(p.march),
        ...Object.values(p.attack),
        p.expire,
        p.dead,
      ]),
  );
  if (mixed && (!combat || mixedIds.size !== 34))
    throw Error('Mixed-unit original animations are missing; run assets:import.');
  if (existing && extra.size !== 10)
    throw Error('Original standing/marching views are missing. Reopen after assets:import.');
  if (combat && (!existing || combatIds.size !== 3))
    throw Error('Combat resources are missing; run assets:import.');
  const resources = Object.values(pack.resources).filter((r) =>
    existing
      ? r.id === 'GRAPHICS/NOVA_B.COL' ||
        ((extra.has(r.id) || (combat && combatIds.has(r.id)) || (mixed && mixedIds.has(r.id))) &&
          !existing.sequences.has(r.id) &&
          !(r.id === pack.combat?.cards && existing.combatCards))
      : !extra.has(r.id) && !combatIds.has(r.id) && !mixedIds.has(r.id),
  );
  // Campaign v8 has its own roster. Skip the inspection FLCs and read the pinned
  // card table from the same unfiltered BATLP0 manifest, including regional fields.
  const [{ buffers, sourceBytes }, cards] = await Promise.all([
    readOriginalSceneResources(signal, 'battlefield', resources),
    campaignField ? readBattlefieldCards(originalPack, signal) : undefined,
  ]);
  const decoding = performance.now();
  const source = (id: string) => {
    const b = buffers.get(id);
    if (!b) throw Error(`Missing pack identity ${id}`);
    return b;
  };
  const scene = existing?.scene ?? decodeBattlefieldScene(source(`SCENES/${pack.sceneId}.SCN`));
  if (!existing && selected !== 'BATLP0')
    pack.unsupported = [
      ...scene.unsupported,
      'Terrain battle rules use separately qualified layout data. Visual material and scenery choices do not establish passability.',
      'SCN music/map zoom and original distance shading are retained without playback or native projection/shading.',
      'Panorama preserves SCN panel order; modern equirectangular projection is a presentation approximation.',
      'Sample actors, headings and phases are inspection fixtures, not original deployment.',
    ];
  const wad = existing?.wad ?? decodeBattlefieldWad(source(`WADS/${pack.sceneId}.WAD`));
  const cells =
    existing?.cells ??
    (environment?.geometry === 'bsp'
      ? sceneCells(wad, decodeSceneBsp(wad, source(`WADS/${pack.sceneId}.WAD`)))
      : undefined);
  const col = source(`GRAPHICS/${scene.palette.toUpperCase()}.COL`);
  if (col.length !== 776 || new DataView(col.buffer).getUint32(4, true) !== 0xb123)
    throw Error('Invalid scene palette');
  const palette = col.slice(8);
  const { images, sequences, decodedBytes } = decodeOriginalSceneImages(
    signal,
    resources,
    buffers,
    palette,
    existing,
  );
  return {
    pack,
    wad,
    scene,
    images,
    sequences,
    cells,
    combatCards: cards ?? (
      combat && buffers.has(pack.combat!.cards)
        ? Array.from(source(pack.combat!.cards))
        : existing?.combatCards),
    loadMs: (existing?.loadMs ?? 0) + performance.now() - start,
    decodeMs: (existing?.decodeMs ?? 0) + performance.now() - decoding,
    sourceBytes: (existing?.sourceBytes ?? 0) + sourceBytes + (cards?.length ?? 0) - (existing ? col.length : 0),
    decodedBytes: (existing?.decodedBytes ?? 0) + decodedBytes,
  };
}

/** Load the small secondary actor pack only when a battle actually begins. */
export async function loadStrikeSequences(signal:AbortSignal,art:BattlefieldArt){
  const clips=art.pack.effectSequences;
  const palette=art.pack.resources['GRAPHICS/NOVA_B.COL'];
  if(!palette || !clips || clips.length!==27 || clips.some(r=>r.source!=='RESFILES/LOWRES.RES' ||
    r.file!=='raw/'+r.id || !r.id.startsWith('LOWRES/') || !r.id.endsWith('.FLC')))
    throw Error('The original battle effect pack is unavailable');
  const {buffers,sourceBytes}=await readOriginalSceneResources(signal,'battlefield',[palette,...clips]);
  const {sequences,decodedBytes}=decodeOriginalSceneImages(signal,clips,buffers,buffers.get(palette.id)!.slice(8));
  return {sequences,sourceBytes,decodedBytes};
}

/** Shared original-resource fetcher for both scene modes on the existing asset route. */
async function readOriginalSceneResources(
  signal: AbortSignal,
  directory: 'battlefield' | 'adventure',
  resources: BattlefieldResource[],
) {
  const buffers = new Map<string, Uint8Array>();
  let sourceBytes = 0;
  const read = async (r: BattlefieldResource) => {
    if (!/^raw\/[\w/.]+$/.test(r.file) || r.file.includes('..') || r.bytes > 16_000_000)
      throw Error('Unsafe battlefield resource');
    const response = await fetch('/original/' + directory + '/' + r.file, { signal });
    if (!response.ok) throw Error(`Missing original resource ${r.id}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== r.bytes) throw Error(`Resource length mismatch: ${r.id}`);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
      v.toString(16).padStart(2, '0'),
    ).join('');
    if (digest !== r.sha256) throw Error(`Resource hash mismatch: ${r.id}`);
    buffers.set(r.id, bytes);
    sourceBytes += bytes.length;
  };
  // Bound simultaneous requests without keeping a global cache alive after exit.
  for (let i = 0; i < resources.length; i += 8)
    await Promise.all(resources.slice(i, i + 8).map(read));

  return { buffers, sourceBytes };
}

function decodeOriginalSceneImages(
  signal: AbortSignal,
  resources: BattlefieldResource[],
  buffers: Map<string, Uint8Array>,
  palette: Uint8Array,
  existing?: Pick<BattlefieldArt, 'images' | 'sequences'>,
) {
  const source = (id: string) => {
    const b = buffers.get(id);
    if (!b) throw Error('Missing scene resource ' + id);
    return b;
  };
  const images = new Map<string, SceneImage>(existing?.images),
    sequences = new Map<string, SpriteSequence>(existing?.sequences);
  let decodedBytes = 0;
  for (const resource of resources) {
    if (signal.aborted) throw new DOMException('Review closed', 'AbortError');
    if (resource.id.endsWith('.PCX')) {
      const bitmap = decodeIndexedBitmap(source(resource.id));
      if (resource.resourceFlags !== 3)
        throw Error(`Unqualified bitmap storage flags: ${resource.id}`);
      const metadata = spriteMarker(bitmap.width, bitmap.height, bitmap.pixels);
      const scenery = resource.id.startsWith('THINGPCX/');
      // World bitmaps are column-major. Floor resources use the opposite storage orientation.
      const transpose = scenery || !resource.id.startsWith('TEXTURES/F_');
      const rgba = indexedRgba(
        bitmap.pixels,
        bitmap.width,
        bitmap.height,
        palette,
        transpose,
        scenery || (!resource.id.startsWith('TEXTURES/F_') && bitmap.pixels[0] === 0),
        metadata.marker,
      );
      images.set(resource.id, {
        ...rgba,
        scale: metadata.scale,
        pivot: scenery ? rgba.width / 2 : (metadata.marker ?? bitmap.center),
      });
      decodedBytes += rgba.rgba.length;
    } else if (resource.id.endsWith('.FLC')) {
      const bytes = source(resource.id),
        header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (
        header.getUint16(6, true) > 64 ||
        header.getUint16(8, true) * header.getUint16(10, true) * header.getUint16(6, true) >
          8_000_000
      )
        throw Error('Animation exceeds prototype budget');
      const animation = decodeFlc(bytes, palette, true);
      if (
        animation.frameCount !== resource.frames ||
        animation.width !== resource.width ||
        animation.height !== resource.height
      )
        throw Error('Animation catalog mismatch');
      const { marker, scale } = spriteMarker(
        animation.width,
        animation.height,
        animation.frames[0]!.pixels,
      );
      const frames = animation.frames.map((f) => ({
        ...indexedRgba(f.pixels, animation.width, animation.height, f.palette, true, true, marker),
        scale,
        pivot: marker ?? 0,
      }));
      if (!(animation.frameMs > 0)) throw Error('Animation has no source timing');
      decodedBytes += frames.reduce((sum, f) => sum + f.rgba.length, 0);
      sequences.set(resource.id, { id: resource.id, frames, frameMs: animation.frameMs });
    }
  }

  return { images, sequences, decodedBytes };
}

import { levels, expeditions, isExpedition } from '../core/adventure-expeditions';
export async function loadAdventureArt(
  signal: AbortSignal,
  encounter = false,
  selected: AdventurePack['sceneId'] = 'TUTOR',
  player = false,
) {
  const start = performance.now(),
    response = await fetch(
      '/original/adventure/' + (isExpedition(selected) ? expeditions[selected].slug + '.json' : selected === 'TUTOR' ? 'manifest.json' : selected === 'NOWEL_KW' ? 'rose-palace.json' : 'malentor.json'),
      { signal },
    );
  if (!response.ok)
    throw Error('Original Adventure pack is unavailable. Run the existing assets:import command.');
  const pack = (await response.json()) as AdventurePack;
  if (
    pack.version !== 1 ||
    pack.sceneId !== selected ||
    pack.slice !== (isExpedition(selected) ? selected+'-v1' : selected === 'TUTOR' ? 'TUTOR-entrance-v1' : selected === 'NOWEL_KW' ? 'NOWEL_KW-v1' : 'DOOM_MW-entrance-v1') ||
    Object.keys(pack.resources).length > (selected === 'TUTOR' ? 128 : levels[selected]?464:isExpedition(selected)?336:256)
  )
    throw Error('Unsupported Adventure pack');
  if (encounter && !pack.encounter) throw Error('Original encounter resources are unavailable.');
  if (player && (pack.playerVisual?.version !== 1 || pack.playerVisual.character !== 'anuire-regent-001' ||
    pack.playerVisual.type !== 100 || pack.playerVisual.resources.length !== 15))
    throw Error('Original Liliene body art is unavailable. Run the existing assets:import command.');
  const extras = new Set(pack.encounter?.resources ?? []);
  const playerIds = new Set(pack.playerVisual?.resources ?? []);
  const resources = Object.values(pack.resources).filter((r) => (encounter || !extras.has(r.id)) && (player || !playerIds.has(r.id)));
  const { buffers, sourceBytes } = await readOriginalSceneResources(signal, 'adventure', resources);
  const source = (id: string) => {
    const b = buffers.get(id);
    if (!b) throw Error('Missing original ' + id);
    return b;
  };
  const decoding = performance.now(),
    wad = decodeBattlefieldWad(source(`WADS/${selected}.WAD`), selected);
  const scene =
      selected === 'TUTOR'
        ? decodeAdventureScene(source('SCENES/TUTOR.SCN'))
        : isExpedition(selected) ? decodeExpeditionScene(source('SCENES/'+selected+'.SCN'), selected)
        : selected === 'NOWEL_KW' ? decodePalaceScene(source('SCENES/NOWEL_KW.SCN'))
        : decodeMalentorScene(source('SCENES/DOOM_MW.SCN')),
    bsp = decodeSceneBsp(wad, source(`WADS/${selected}.WAD`)),
    cells = sceneCells(wad, bsp);
  if (selected === 'TUTOR') {
    const strings = decodeStrings(source('STRDAT.DAT'));
    if (
      pack.dialogs.length !== 14 ||
      pack.dialogs.some(
        (d) => strings.entries[d.id]?.offset !== d.offset || strings.entries[d.id]?.text !== d.text,
      )
    )
      throw Error('Adventure dialogue provenance mismatch');
  } else if (pack.dialogs.length || pack.encounter)
    throw Error('Unexpected normal-entrance dialogue or personal encounter');
  const col = source('GRAPHICS/NOVA_D.COL');
  if (
    col.length !== 776 ||
    new DataView(col.buffer, col.byteOffset, col.byteLength).getUint32(4, true) !== 0xb123
  )
    throw Error('Invalid original Adventure palette');
  const level=levels[selected];
  // Keep the score beside the decoded art, outside the joined world and its save fingerprint.
  const musicCues: Record<string, number> = {};
  function readMusic(map: ReturnType<typeof decodeBattlefieldScene>) {
    const cue = map.sections.find(section => section.name === 'Music')?.lines[0];
    if (cue && /^\d+$/.test(cue)) musicCues[map.wad.slice(0, -4).toUpperCase()] = Number(cue);
  }
  readMusic(scene);
  const cave = selected === 'DOOM_MW'
    ? decodeCaveSpace(source('WADS/DOOM2MW.WAD'), source('SCENES/DOOM2MW.SCN'))
    : undefined;
  if (cave) readMusic(cave.scene);
  let other;
  if(level && isExpedition(selected)) {
    const raw=source('WADS/'+level.second+'.WAD');
    readMusic(decodeExpeditionScene(source('SCENES/'+level.second+'.SCN'),selected,true));
    const wad=decodeBattlefieldWad(raw), bsp=decodeSceneBsp(wad,raw);
    other={wad,bsp,cells:sceneCells(wad,bsp)};
  }
  const decoded = decodeOriginalSceneImages(signal, resources, buffers, col.slice(8));
  return {
    other,
    palette:col.slice(8),
    pack,
    wad,
    scene,
    bsp,
    cells,
    cave,
    musicCues,
    personal: encounter
      ? {
          character: decodeAdventureAvatar(source(pack.encounter!.avatar)),
          enemy: decodeAdventureAvatar(source(pack.encounter!.enemy)),
          help: decodeGoblinHelp(source(pack.encounter!.rules)),
        }
      : undefined,
    ...decoded,
    sourceBytes,
    loadMs: performance.now() - start,
    decodeMs: performance.now() - decoding,
  };
}
export type AdventureArt = Awaited<ReturnType<typeof loadAdventureArt>>;
