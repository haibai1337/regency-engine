import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { OriginalDisc } from './disc.ts';
import { decodeResourceDirectory, unpackResource } from './resources.ts';
import {
  decodeBattlefieldWad,
  decodeBattlefieldScene,
  sectorRings,
  type BattlefieldPack,
  type BattlefieldResource,
} from './battlefield.ts';
import { originalArtNames } from './art-identities.ts';
import { prepareBattlefieldEnvironments } from './battlefield-environments.ts';
import { ensureBattlefieldRoster } from './battlefield-roster.ts';
import { prepareCharacterAnimation } from './character-animation.ts';

const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
// Keep the effect roster separate from inspection resources and the hashed
// troop matrix. No new extraction is necessary when this extension is intact.
const effectNames = [
  ...['ARROWS','Q_FRB1','Q_PLS2','Q_LIT1'].flatMap(stem =>
    ['0','3','5','7','9'].map(view => stem+'S'+view)),
  'Q_PLS3S0','Q_FRB1X0','Q_PLS2X0','Q_PLS3X0','Q_LIT1X0','A_HRS2M5','A_HRS4M5',
].map(name=>'LOWRES/'+name+'.FLC');
function ensureEffects(root:string,pack:BattlefieldPack,catalogBytes:Buffer,directory:string,existingDisc?:OriginalDisc){
  if(pack.effectSequences?.length===effectNames.length && pack.effectSequences.every((r,i)=>
    r.id===effectNames[i] && r.file==='raw/'+r.id && existsSync(resolve(directory,r.file)) &&
    hash(readFileSync(resolve(directory,r.file)))===r.sha256)) return false;
  const image = resolve(root, 'reference/original/RPGBGA.BIN');
  if (!existingDisc && !existsSync(image)) return false;
  const disc = existingDisc ?? new OriginalDisc(image);
  try{
    const catalog=JSON.parse(catalogBytes.toString()) as {records:BattlefieldResource[]};
    const source='RESFILES/LOWRES.RES',archive=disc.file(source);
    const sourceSha256=hash(archive);
    if(sourceSha256!=='50ba463beeaf36d43c469ca313cfdf186955ffbac5dfe119c9aa7a9a9b47a9c9')
      throw Error('Battlefield animation archive changed');
    const members=decodeResourceDirectory(archive);
    pack.effectSequences=effectNames.map(id=>{
      const r=catalog.records.find(row=>row.id===id);
      const member=members.find(m=>m.name===id.split('/')[1]);
      if(!r || r.source!==source || !member || r.offset!==member.offset || r.packedSize!==member.packedSize)
        throw Error('Unqualified battlefield effect '+id);
      const data=unpackResource(member),file='raw/'+id;
      if(hash(data)!==r.sha256 || data.length>1_000_000) throw Error('Battlefield effect hash mismatch '+id);
      const path=resolve(directory,file);
      if(!existsSync(path) || hash(readFileSync(path))!==r.sha256) writeFileSync(path,data);
      return {id,file,source,sourceSha256,offset:r.offset,packedSize:r.packedSize,bytes:data.length,
        resourceFlags:member.flags,sha256:r.sha256,width:r.width,height:r.height,frames:r.frames};
    });
    return true;
  }finally{if(!existingDisc)disc.close()}
}
/** Small child pack in the existing pipeline. Original bytes only; no image regeneration. */
export function prepareBattlefieldAssets(root: string, existingDisc?: OriginalDisc, progress?: (fraction: number) => void) {
  prepareCharacterAnimation(root, existingDisc);
  const directory = resolve(root, 'reference/assets/battlefield');
  const catalogBytes = readFileSync(resolve(root, 'reference/assets/manifest.json'));
  const fingerprint = hash('BATLP0-review-5:' + hash(catalogBytes));
  const index = resolve(directory, 'manifest.json');
  if (existsSync(index)) {
    const previous = JSON.parse(readFileSync(index, 'utf8')) as BattlefieldPack;
    if (
      previous.fingerprint === fingerprint &&
      previous.movement?.nativeType === 628 &&
      Object.values(previous.resources).every(
        (r) =>
          existsSync(resolve(directory, r.file)) &&
          hash(readFileSync(resolve(directory, r.file))) === r.sha256,
      )
    ) {
      if(ensureEffects(root,previous,catalogBytes,directory,existingDisc))
        writeFileSync(index,JSON.stringify(previous,null,2)+'\n');
      prepareBattlefieldEnvironments(root, previous, existingDisc);
      ensureBattlefieldRoster(root, existingDisc, progress);
      return;
    }
  }
  const catalog = JSON.parse(catalogBytes.toString()) as {
    containers: { name: string; sha256: string }[];
    records: (BattlefieldResource & { packedSize: number })[];
  };
  const pack: BattlefieldPack = {
    version: 1,
    fingerprint,
    sceneId: 'BATLP0',
    resources: {},
    scenery: {},
    actors: [],
    unsupported: [],
  };
  const put = (r: BattlefieldResource, bytes: Uint8Array) => {
    if (hash(bytes) !== r.sha256) throw Error(`Battlefield source hash mismatch: ${r.id}`);
    const target = resolve(directory, r.file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    pack.resources[r.id] = r;
  };
  const disc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
  try {
    const loose = (id: string) => {
      const entry = disc.entries.find((e) => e.name === id);
      if (!entry || entry.bytes > 16_000_000)
        throw Error(`Missing/oversized battlefield source: ${id}`);
      const bytes = disc.file(id);
      put(
        {
          id,
          source: id,
          extent: entry.extent,
          offset: entry.extent * 2048,
          bytes: bytes.length,
          sha256: hash(bytes),
          file: 'raw/' + id,
        },
        bytes,
      );
      return bytes;
    };
    const wad = decodeBattlefieldWad(loose('WADS/BATLP0.WAD'));
    const scene = decodeBattlefieldScene(loose('SCENES/BATLP0.SCN'));
    if (scene.wad.toUpperCase() !== 'BATLP0.WAD') throw Error('Unexpected prototype scene target');
    for (const sector of wad.sectors) sectorRings(wad, sector.id);
    loose(`GRAPHICS/${scene.palette.toUpperCase()}.COL`);
    loose(`GRAPHICS/${scene.palette.toUpperCase()}.SHD`);
    const selected = new Set<string>(wad.textures.map((n) => `TEXTURES/${n}.PCX`));
    for (const n of [...scene.panorama, 'back05x', 'back05z'])
      selected.add(`TEXTURES/${n.toUpperCase()}.PCX`);
    // Existing factual art-name registry, no copied historical implementation.
    for (const t of wad.things) {
      if (t.type === 1) continue; // original player-start marker, not a scenery object
      const name = originalArtNames[t.type];
      if (!name) throw Error(`Unmapped WAD scenery type ${t.type}`);
      pack.scenery[t.type] = `THINGPCX/${name.toUpperCase()}.PCX`;
      selected.add(pack.scenery[t.type]!);
    }
    for (const spec of [
      { nativeType: 628, label: 'Anuirean archer', archive: 'LOWRES', strategicIcon: 3 },
      { nativeType: 16, label: 'Gargoyle', archive: 'MEDFTRES', strategicIcon: null },
      { nativeType: 131, label: 'Harpy', archive: 'HIGHRES', strategicIcon: null },
    ]) {
      const stem = originalArtNames[spec.nativeType]!;
      const views = Object.fromEntries(
        ['0', '3', '5', '7', '9'].map((view) => {
          const id = `${spec.archive}/${stem}A${view}.FLC`;
          selected.add(id);
          return [view, id];
        }),
      );
      pack.actors.push({
        id: `native:${spec.nativeType}`,
        label: spec.label,
        nativeType: spec.nativeType,
        strategicIcon: spec.strategicIcon,
        views,
      });
    }
    // AVATAR.HXX STAND=0/MARCH=11; THINGS.C cAction maps these to S/M.
    // Keep the P2-B views untouched; movement sequences load only on request.
    const action = (letter: string) =>
      Object.fromEntries(
        ['0', '3', '5', '7', '9'].map((view) => {
          const id = `LOWRES/A_BOW2${letter}${view}.FLC`;
          selected.add(id);
          return [view, id];
        }),
      );
    pack.movement = { nativeType: 628, stand: action('S'), march: action('M') };
    pack.combat = {
      cards: 'COMBAT/BATTLECARDS.BIN',
      expire: 'LOWRES/A_BOW2X0.FLC',
      dead: 'LOWRES/A_BOW2Z0.FLC',
    };
    selected.add(pack.combat.expire);
    selected.add(pack.combat.dead);
    pack.mixedCombat = {};
    for (const [nativeType, strategicIcon] of [
      [631, 1],
      [628, 3],
      [629, 9],
    ] as const) {
      const stem = originalArtNames[nativeType]!;
      const views = (letter: string) =>
        Object.fromEntries(
          ['0', '3', '5', '7', '9'].map((view) => {
            const id = `LOWRES/${stem}${letter}${view}.FLC`;
            selected.add(id);
            return [view, id];
          }),
        );
      const expire = `LOWRES/${stem}X0.FLC`,
        dead = `LOWRES/${stem}Z0.FLC`;
      selected.add(expire);
      selected.add(dead);
      pack.mixedCombat[nativeType] = {
        nativeType,
        strategicIcon,
        stand: views('S'),
        march: views('M'),
        attack: views('A'),
        expire,
        dead,
      };
    }
    // Original retail data, independently matched in WINBR.EXE and NOVA.EXE.
    // Offset is relative to NOVA.EXE, not an absolute disc address. Never execute it.
    const executable = disc.file('NOVA.EXE');
    const sourceSha256 = 'c509c158be2111042f6a2fc5922d95dc71e03cd1cb28deedb90c871c916e5bb2';
    const offset = 1652148;
    if (executable.length !== 1816903 || hash(executable) !== sourceSha256)
      throw Error('Unqualified combat-card executable');
    put(
      {
        id: pack.combat.cards,
        source: 'NOVA.EXE',
        extent: disc.entries.find((e) => e.name === 'NOVA.EXE')!.extent,
        offset,
        bytes: 693,
        sha256: '0e95a12f7d68566c2ebed1e5e34dfd0fe3a802e4fd4f96e4d1bb7f17f4715a5d',
        file: 'raw/' + pack.combat.cards,
        sourceSha256,
        sourceBytes: executable.length,
      },
      executable.subarray(offset, offset + 693),
    );
    const records = [...selected].map((id) => {
      const record = catalog.records.find((r) => r.id === id);
      if (!record) throw Error(`Uncatalogued battlefield resource: ${id}`);
      return record;
    });
    for (const source of new Set(records.map((r) => r.source))) {
      const bytes = disc.file(source);
      if (hash(bytes) !== catalog.containers.find((c) => c.name === source)?.sha256)
        throw Error(`Archive changed: ${source}`);
      const members = decodeResourceDirectory(bytes);
      for (const r of records.filter((r) => r.source === source)) {
        const member = members.find((m) => m.name === r.id.split('/')[1]);
        if (!member || member.offset !== r.offset)
          throw Error(`Resource identity changed: ${r.id}`);
        const bytes = unpackResource(member);
        put(
          {
            id: r.id,
            source,
            offset: r.offset,
            packedSize: r.packedSize,
            bytes: bytes.length,
            sha256: r.sha256,
            width: r.width,
            height: r.height,
            frames: r.frames,
            resourceFlags: member.flags,
            file: 'raw/' + r.id,
          },
          bytes,
        );
      }
    }
    pack.unsupported = [
      ...scene.unsupported,
      'Music cue 100 and Map ZoomFactor 20 are retained; this silent review uses its own camera.',
      'WAD thing 1 is retained as a player-start marker. No actors or rules are inferred from it.',
      'Line flags/tags, BSP, REJECT and BLOCKMAP remain source data; movement uses only the qualified BATLP0 logical grid, not physical collision or triggers.',
      'Panorama panels keep SCN order; modern camera projection/elevation is a presentation approximation.',
      'Animated sample placement, headings and phase offsets are review fixtures, not original army deployment.',
      'Native distance shading, faction remaps, effects and retail camera/animation scheduling are not reproduced.',
    ];
    mkdirSync(directory, { recursive: true });
    ensureEffects(root,pack,catalogBytes,directory,disc);
    writeFileSync(index, JSON.stringify(pack, null, 2) + '\n');
    prepareBattlefieldEnvironments(root, pack, disc);
    ensureBattlefieldRoster(root, disc, progress);
  } finally {
    if (!existingDisc) disc.close();
  }
}
