import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { OriginalDisc } from './disc.ts';
import { decodeResourceDirectory, unpackResource } from './resources.ts';
import {
  decodeBattlefieldWad,
  decodeBattlefieldScene,
  sectorRings,
  type BattlefieldPack,
  type BattlefieldResource,
  type BattlefieldSceneId,
  type BattlefieldEnvironment,
} from './battlefield.ts';
import { originalArtNames } from './art-identities.ts';
import { decodeSceneBsp, sceneCells } from './scene-space.ts';

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
/** Extension of the existing battlefield child pack: static original resources only. */
export function prepareBattlefieldEnvironments(
  root: string,
  pack: BattlefieldPack,
  existingDisc?: OriginalDisc,
) {
  if (Object.keys(pack.environments ?? {}).length === 16) return;
  const directory = resolve(root, 'reference/assets/battlefield');
  const catalog = JSON.parse(
    readFileSync(resolve(root, 'reference/assets/manifest.json'), 'utf8'),
  ) as {
    containers: { name: string; sha256: string }[];
    records: (BattlefieldResource & { packedSize: number })[];
  };
  const disc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
  const put = (resource: BattlefieldResource, bytes: Uint8Array) => {
    if (hash(bytes) !== resource.sha256)
      throw Error('Environment source hash mismatch: ' + resource.id);
    if (!pack.resources[resource.id]) {
      const file = resolve(directory, resource.file);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes);
      pack.resources[resource.id] = resource;
    } else if (pack.resources[resource.id]!.sha256 !== resource.sha256)
      throw Error('Changed original environment resource');
  };
  try {
    const environments: NonNullable<BattlefieldPack['environments']> = {};
    const selected = new Set<string>();
    for (const family of ['M', 'P', 'S', 'W'] as const)
      for (const variant of [0, 1, 2, 3] as const) {
        const id: BattlefieldSceneId = `BATL${family}${variant}`;
        const loose = (name: string) => {
          const entry = disc.entries.find((e) => e.name === name);
          if (!entry || entry.bytes > 16_000_000)
            throw Error('Missing original environment: ' + name);
          const bytes = disc.file(name);
          put(
            {
              id: name,
              source: name,
              extent: entry.extent,
              offset: entry.extent * 2048,
              bytes: bytes.length,
              sha256: hash(bytes),
              file: 'raw/' + name,
            },
            bytes,
          );
          return bytes;
        };
        const wadBytes = loose(`WADS/${id}.WAD`),
          sceneBytes = loose(`SCENES/${id}.SCN`);
        const wad = decodeBattlefieldWad(wadBytes),
          scene = decodeBattlefieldScene(sceneBytes);
        if (scene.wad.toUpperCase() !== `${id}.WAD` || scene.palette.toUpperCase() !== 'NOVA_B')
          throw Error('Unqualified environment scene');
        let geometry: BattlefieldEnvironment['geometry'] = 'rings';
        try {
          for (const sector of wad.sectors) sectorRings(wad, sector.id);
        } catch {
          sceneCells(wad, decodeSceneBsp(wad, wadBytes));
          geometry = 'bsp';
        }
        const scenery: Record<number, string> = {};
        const palette = `GRAPHICS/${scene.palette.toUpperCase()}.COL`;
        const resources = new Set([
          `WADS/${id}.WAD`,
          `SCENES/${id}.SCN`,
          palette,
          `GRAPHICS/${scene.palette.toUpperCase()}.SHD`,
        ]);
        for (const name of wad.textures) resources.add(`TEXTURES/${name}.PCX`);
        const fillers = scene.panorama.at(-1)!.slice(0, -1);
        for (const name of [...scene.panorama, fillers + 'x', fillers + 'z'])
          resources.add(`TEXTURES/${name.toUpperCase()}.PCX`);
        for (const thing of wad.things) {
          if (thing.type === 1) continue;
          const name = originalArtNames[thing.type];
          if (!name) throw Error('Unknown environment scenery type ' + thing.type);
          scenery[thing.type] = `THINGPCX/${name.toUpperCase()}.PCX`;
          resources.add(scenery[thing.type]!);
        }
        for (const name of resources) if (!pack.resources[name]) selected.add(name);
        environments[id] = {
          id,
          family: ({ M: 'Mountains', P: 'Plains', S: 'Swamp', W: 'Woodland' } as const)[family],
          resources: [...resources],
          scenery,
          geometry,
          sourceHashes: {
            [`WADS/${id}.WAD`]: hash(wadBytes),
            [`SCENES/${id}.SCN`]: hash(sceneBytes),
            [palette]: pack.resources[palette]!.sha256,
          },
        };
      }
    const records = [...selected].map((id) => {
      const record = catalog.records.find((r) => r.id === id);
      if (!record) throw Error('Uncatalogued environment ' + id);
      return record;
    });
    for (const container of new Set(records.map((r) => r.source))) {
      const bytes = disc.file(container);
      if (hash(bytes) !== catalog.containers.find((c) => c.name === container)?.sha256)
        throw Error('Changed environment container');
      const members = decodeResourceDirectory(bytes);
      for (const record of records.filter((r) => r.source === container)) {
        const member = members.find((m) => m.name === record.id.split('/')[1]);
        if (!member || member.offset !== record.offset) throw Error('Changed environment member');
        const payload = unpackResource(member);
        put(
          {
            ...record,
            bytes: payload.length,
            resourceFlags: member.flags,
            file: 'raw/' + record.id,
          },
          payload,
        );
      }
    }
    pack.environments = environments;
    writeFileSync(resolve(directory, 'manifest.json'), JSON.stringify(pack, null, 2) + '\n');
  } finally {
    if (!existingDisc) disc.close();
  }
}
