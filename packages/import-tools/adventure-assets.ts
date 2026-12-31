import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { OriginalDisc } from './disc.ts';
import { decodeResourceDirectory, unpackResource } from './resources.ts';
import { decodeBattlefieldWad, sectorRings, type BattlefieldResource } from './battlefield.ts';
import { levels, needsBspRings, expeditionList, expeditions, isExpedition, type Expedition } from '../core/adventure-expeditions.ts';
import { decodeExpeditionScene, decodePalaceScene, palaceGeometry, PALACE_SOURCES, PALACE_ACTORS, decodeAdventureScene, decodeMalentorScene, checkCaveScene, CAVE_WAD_SHA, CAVE_SCN_SHA, type AdventurePack } from './adventure.ts';
import { decodeSceneBsp, sceneCells } from './scene-space.ts';
import { decodeStrings } from './strings.ts';
import { originalArtNames } from './art-identities.ts';
import { decodeAdventureAvatar, decodeGoblinHelp } from './adventure-personal.ts';
import { decodeAdventureAdmission } from './adventure-admission.ts';
import { validateAdventureAdmission, type AdventureAdmissionCatalog } from '../core/adventure-admission.ts';
import { validateDiscoveryProof } from '../core/adventure-discovery.ts';
import { decodeAdventureDiscoveryProof } from './adventure-discovery.ts';
const hash = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');
/** Narrow stage of the existing importer: original bytes only, reusing complete outputs. */
export function prepareAdventureAssets(
  root: string,
  existingDisc?: OriginalDisc,
  onScene?: (current: number, total: number, title: string) => void,
) {
  const directory = resolve(root, 'reference/assets/adventure'),
    index = resolve(directory, 'manifest.json');
  const catalogBytes = readFileSync(resolve(root, 'reference/assets/manifest.json'));
  const catalogHash = hash(catalogBytes);
  const scenes = ['DOOM_MW', 'NOWEL_KW', ...expeditionList.map(site => site.pack)] as const;
  const total = scenes.length + 1; // The Ruidewash tutorial is prepared last.
  for (const [index, scene] of scenes.entries()) {
    const title = isExpedition(scene) ? expeditions[scene].title :
      scene === 'DOOM_MW' ? 'Malentor’s Tower' : 'Rose Palace';
    onScene?.(index + 1, total, title);
    prepareExpedition(root, catalogBytes, catalogHash, scene, existingDisc);
  }
  onScene?.(total, total, 'Ruidewash');
  const fingerprint = hash('TUTOR-entrance-encounter-1:' + catalogHash);
  // Metadata only: reuse every recovered media output and the selected-scene fingerprint.
  const existing = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) as AdventurePack : undefined;
  let discovery: AdventurePack['discovery'];
  try { discovery = validateDiscoveryProof(existing?.discovery); } catch { /* qualify the CD prefix below */ }
  if (!discovery) {
    const sourceDisc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
    try { discovery = decodeAdventureDiscoveryProof(sourceDisc.filePrefix('WINBR.EXE', 1_600_000)); }
    finally { if (!existingDisc) sourceDisc.close(); }
  }
  let admission: AdventureAdmissionCatalog | undefined;
  try { admission = validateAdventureAdmission(existing?.admission); } catch { /* prepare missing/changed metadata once */ }
  if (!admission) {
    const sourceDisc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
    try {
      const paths = { executablePrefix: 'WINBR.EXE', template: 'RLMSTART.DAT', strings: 'STRDAT.DAT', rules: 'RULES.TXT' };
      const extent = (id: string) => {
        const e = sourceDisc.entries.find(e => e.name === id);
        if (!e) throw Error('Missing original admission input ' + id);
        return e.extent;
      };
      admission = validateAdventureAdmission(decodeAdventureAdmission({
        executablePrefix: sourceDisc.filePrefix(paths.executablePrefix, 1_600_000),
        template: sourceDisc.file(paths.template), strings: sourceDisc.file(paths.strings), rules: sourceDisc.file(paths.rules),
        extents: { executablePrefix: extent(paths.executablePrefix), template: extent(paths.template), strings: extent(paths.strings), rules: extent(paths.rules) },
      }));
    } finally { if (!existingDisc) sourceDisc.close(); }
  }
  if (existing) {
    const old = existing;
    if (
      old.fingerprint === fingerprint &&
      Object.values(old.resources).every(
        (r) =>
          existsSync(resolve(directory, r.file)) &&
          hash(readFileSync(resolve(directory, r.file))) === r.sha256,
      )
    ) {
      if (JSON.stringify(old.admission) !== JSON.stringify(admission) || JSON.stringify(old.discovery) !== JSON.stringify(discovery)) {
        old.admission = admission;
        old.discovery = discovery;
        writeFileSync(index, JSON.stringify(old, null, 2) + '\n');
      }
      preparePlayerVisual(root, old, existingDisc);
      return;
    }
  }
  const catalog = JSON.parse(catalogBytes.toString()) as {
    containers: { name: string; sha256: string }[];
    records: (BattlefieldResource & { packedSize: number })[];
  };
  const pack: AdventurePack = {
    version: 1,
    sceneId: 'TUTOR',
    slice: 'TUTOR-entrance-v1',
    fingerprint,
    resources: {},
    scenery: {},
    animations: {},
    dialogs: [],
    unsupported: [],
    admission,
    discovery,
  };
  const put = (resource: BattlefieldResource, bytes: Uint8Array) => {
    if (hash(bytes) !== resource.sha256)
      throw Error('Adventure source hash mismatch: ' + resource.id);
    const file = resolve(directory, resource.file);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
    pack.resources[resource.id] = resource;
  };
  const disc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
  try {
    const loose = (id: string) => {
      const entry = disc.entries.find((e) => e.name === id);
      if (!entry || entry.bytes > 2_000_000) throw Error('Missing/oversized original ' + id);
      const bytes = disc.file(id);
      put(
        {
          id,
          file: 'raw/' + id,
          source: id,
          extent: entry.extent,
          offset: entry.extent * 2048,
          bytes: bytes.length,
          sha256: hash(bytes),
        },
        bytes,
      );
      return bytes;
    };
    const bytes = loose('WADS/TUTOR.WAD'),
      wad = decodeBattlefieldWad(bytes),
      scene = decodeAdventureScene(loose('SCENES/TUTOR.SCN'));
    sceneCells(wad, decodeSceneBsp(wad, bytes));
    loose('GRAPHICS/NOVA_D.COL');
    loose('GRAPHICS/NOVA_D.SHD');
    loose('TEXT/TUTOR.ADV');
    loose('TEXT/TUTOR.TXT');
    const strings = decodeStrings(loose('STRDAT.DAT'));
    const avatar = 'SCENES/ID1028.AVA',
      enemy = 'SCENES/ID124.AVA',
      rules = 'RULES.TXT';
    decodeAdventureAvatar(loose(avatar));
    decodeAdventureAvatar(loose(enemy));
    decodeGoblinHelp(loose(rules));
    const views = (action: string) =>
      Object.fromEntries(
        ['0', '3', '5', '7', '9'].map((v) => [v, `HIGHRES/GOBGD1${action}${v}.FLC`]),
      );
    pack.encounter = {
      character: 'anuire-regent-001',
      avatar,
      enemy,
      rules,
      attack: views('A'),
      expire: 'HIGHRES/GOBGD1X0.FLC',
      dead: 'HIGHRES/GOBGD1Z0.FLC',
      resources: [],
    };
    pack.encounter.resources = [
      avatar,
      enemy,
      rules,
      ...Object.values(pack.encounter.attack),
      pack.encounter.expire,
      pack.encounter.dead,
    ];
    pack.dialogs = [scene.opening, ...scene.dialogs.map((d) => d.stringId)].map((id) => {
      const e = strings.entries[id];
      if (!e || e.text.length > 10000) throw Error('Missing original dialogue');
      return { id, offset: e.offset, text: e.text };
    });
    const selected = new Set(wad.textures.map((n) => `TEXTURES/${n}.PCX`));
    for (const id of pack.encounter.resources.filter((id) => id.endsWith('.FLC'))) selected.add(id);
    for (const name of [...scene.panorama, 'BACK05X', 'BACK05Z'])
      selected.add(`TEXTURES/${name.toUpperCase()}.PCX`);
    for (const thing of wad.things) {
      if (thing.type === 1) continue;
      const name = originalArtNames[thing.type]?.toUpperCase();
      if (!name || name === '------') throw Error('Unknown TUTOR thing ' + thing.type);
      if (thing.type === 124) {
        pack.animations[124] = Object.fromEntries(
          ['0', '3', '5', '7', '9'].map((v) => [v, `HIGHRES/${name}S${v}.FLC`]),
        );
      } else if ([173, 273].includes(thing.type))
        pack.animations[thing.type] = { '0': `MEDFTRES/${name}S0.FLC` };
      else pack.scenery[thing.type] = `THINGPCX/${name}.PCX`;
    }
    for (const id of [
      ...Object.values(pack.scenery),
      ...Object.values(pack.animations).flatMap((v) => Object.values(v)),
    ])
      selected.add(id);
    const records = [...selected].map((id) => {
      const r = catalog.records.find((r) => r.id === id);
      if (!r) throw Error('Uncatalogued Adventure resource ' + id);
      return r;
    });
    if (records.length > 120) throw Error('Adventure selection exceeds bounded budget');
    for (const source of new Set(records.map((r) => r.source))) {
      const archive = disc.file(source), sourceSha256 = hash(archive);
      if (sourceSha256 !== catalog.containers.find((c) => c.name === source)?.sha256)
        throw Error('Original archive changed ' + source);
      const members = decodeResourceDirectory(archive);
      for (const r of records.filter((r) => r.source === source)) {
        const member = members.find((m) => m.name === r.id.split('/')[1]);
        if (!member || member.offset !== r.offset) throw Error('Original identity changed ' + r.id);
        const bytes = unpackResource(member);
        put(
          {
            id: r.id,
            source,
            sourceSha256,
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
      'Exploration observer only: no authoritative party loadout, personal combat, HP, inventory, spells, XP or campaign return is activated.',
      'Only the first manual door (linedefs 13/14, sector 2) and SCN dialogue crossings are interactive; later doors/switches, quest relic, hazards, jump/crouch/flying and exits remain uninterpreted.',
      'The first combat dialogue (special 212) stops exploration; original goblins are standing visual actors, not combat simulation.',
      'WAD thing flags, scenery/actor collision, native remaps, distance shading, panorama projection, source camera/door clock and audio cues are not retail-certified.',
      'Special 211 has no DialogTriplines mapping in this SCN. Remaining raw records and complete selected scene are retained.',
      'Only entrance sectors 0/1/2/3/4/5/93 are walkable; original inset beams/column caps 55/56/66-73 in the same room are also presented. Later BSP polygonization differs from linedef area in sectors 30 (about -80), 78 (+12288), and 89 (-6 square map units); no general Adventure floor certification is implied.',
    ];
    mkdirSync(directory, { recursive: true });
    writeFileSync(index, JSON.stringify(pack, null, 2) + '\n');
    preparePlayerVisual(root, pack, disc);
  } finally {
    if (!existingDisc) disc.close();
  }
}

/** Add only Liliene's original directional body art; reuse the complete scene import. */
function preparePlayerVisual(root: string, pack: AdventurePack, existingDisc?: OriginalDisc) {
  const directory = resolve(root, 'reference/assets/adventure');
  if (pack.playerVisual?.version === 1 && pack.playerVisual.resources.every(id => {
    const r = pack.resources[id];
    return r && existsSync(resolve(directory, r.file)) && hash(readFileSync(resolve(directory, r.file))) === r.sha256;
  })) return;
  const avatar = decodeAdventureAvatar(readFileSync(resolve(directory, 'raw/SCENES/ID1028.AVA')));
  if (avatar.type !== 100 || originalArtNames[avatar.type] !== 'LORDF3') throw Error('Unqualified Liliene body art');
  const views = (action: string) => Object.fromEntries(['0', '3', '5', '7', '9'].map(v => [v, `HIGHRES/LORDF3${action}${v}.FLC`]));
  const visual: NonNullable<AdventurePack['playerVisual']> = {
    version: 1, character: 'anuire-regent-001', avatar: 'SCENES/ID1028.AVA', type: 100,
    stand: views('S'), walk: views('W'), crouch: views('C'), resources: [],
  };
  visual.resources = [...Object.values(visual.stand), ...Object.values(visual.walk), ...Object.values(visual.crouch)];
  const catalog = JSON.parse(readFileSync(resolve(root, 'reference/assets/manifest.json'), 'utf8')) as {
    containers: { name: string; sha256: string }[];
    records: (BattlefieldResource & { packedSize: number })[];
  };
  const disc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
  try {
    const source = 'RESFILES/HIGHRES.RES', archive = disc.file(source), sourceSha256 = hash(archive);
    if (sourceSha256 !== catalog.containers.find(c => c.name === source)?.sha256) throw Error('Original character archive changed');
    const members = decodeResourceDirectory(archive);
    for (const id of visual.resources) {
      const r = catalog.records.find(r => r.id === id && r.source === source),
        member = members.find(m => m.name === id.split('/')[1]);
      if (!r || !member || r.offset !== member.offset) throw Error('Missing original player visual ' + id);
      const bytes = unpackResource(member);
      if (hash(bytes) !== r.sha256) throw Error('Original player visual hash mismatch ' + id);
      const resource = { ...r, sourceSha256, resourceFlags: member.flags, bytes: bytes.length, file: 'raw/' + id };
      mkdirSync(dirname(resolve(directory, resource.file)), { recursive: true });
      writeFileSync(resolve(directory, resource.file), bytes);
      pack.resources[id] = resource;
    }
    pack.playerVisual = visual;
    writeFileSync(resolve(directory, 'manifest.json'), JSON.stringify(pack, null, 2) + '\n');
  } finally { if (!existingDisc) disc.close(); }
}

/** Saved normal expeditions share archive verification and retain separate source selections. */
function prepareExpedition(
  root: string,
  catalogBytes: Buffer,
  catalogHash: string,
  sceneId: 'DOOM_MW' | 'NOWEL_KW' | Expedition,
  existingDisc?: OriginalDisc,
) {
  const site = isExpedition(sceneId) ? expeditions[sceneId] : undefined;
  const palace = sceneId === 'NOWEL_KW';
  const directory = resolve(root, 'reference/assets/adventure'), index = resolve(directory, site ? site.slug + '.json' : palace ? 'rose-palace.json' : 'malentor.json');
  const fingerprint = hash((site ? site.pack+'-1:' : palace ? 'NOWEL_KW-1:' : 'DOOM_MW-DOOM2MW-3:') + catalogHash);
  if (existsSync(index)) {
    const old = JSON.parse(readFileSync(index, 'utf8')) as AdventurePack;
    if (old.fingerprint === fingerprint &&
      (sceneId !== 'BARRO_MW' || old.scenery[440]==='THINGPCX/GARGL1.PCX') &&
      Object.values(old.resources).every(r =>
      existsSync(resolve(directory, r.file)) && hash(readFileSync(resolve(directory, r.file))) === r.sha256)) return;
  }
  const pack: AdventurePack = { version: 1, sceneId, slice: site ? site.pack+'-v1' as AdventurePack['slice'] : palace ? 'NOWEL_KW-v1' : 'DOOM_MW-entrance-v1', fingerprint,
    resources: {}, scenery: {}, animations: {}, dialogs: [], unsupported: [] };
  const catalog = JSON.parse(catalogBytes.toString()) as {
    containers: { name: string; sha256: string }[];
    records: (BattlefieldResource & { packedSize: number })[];
  };
  const disc = existingDisc ?? new OriginalDisc(resolve(root, 'reference/original/RPGBGA.BIN'));
  const put = (r: BattlefieldResource, b: Uint8Array) => {
    if (hash(b) !== r.sha256) throw Error('Expedition source hash mismatch: ' + r.id);
    mkdirSync(dirname(resolve(directory, r.file)), { recursive: true });
    if (!existsSync(resolve(directory, r.file)) || hash(readFileSync(resolve(directory, r.file))) !== r.sha256)
      writeFileSync(resolve(directory, r.file), b);
    pack.resources[r.id] = r;
  };
  try {
    const loose = (id: string) => {
      const e = disc.entries.find(e => e.name === id);
      if (!e || e.bytes > 2_000_000) throw Error('Missing/oversized expedition input ' + id);
      const b = disc.file(id);
      put({ id, file: 'raw/' + id, source: id, extent: e.extent, offset: e.extent * 2048,
        bytes: b.length, sha256: hash(b) }, b);
      return b;
    };
    const bytes = loose('WADS/' + sceneId + '.WAD'), wad = decodeBattlefieldWad(bytes,sceneId),
      sceneBytes = loose('SCENES/' + sceneId + '.SCN'),
      scene = site ? decodeExpeditionScene(sceneBytes, site.pack) : (palace ? decodePalaceScene : decodeMalentorScene)(sceneBytes);
    sceneCells(wad, decodeSceneBsp(wad, bytes));
    loose('GRAPHICS/NOVA_D.COL'); loose('GRAPHICS/NOVA_D.SHD');
    const maps = [palace ? palaceGeometry(wad) : wad];
    const level=levels[sceneId];
    if (level && site) {
      const second=level.second;
      const raw=loose('WADS/'+second+'.WAD'), other=decodeBattlefieldWad(raw);
      const details=decodeExpeditionScene(loose('SCENES/'+second+'.SCN'),site.pack,true);
      if(details.panorama.join()!==scene.panorama.join()) throw Error('Different second panorama.');
      sceneCells(other,decodeSceneBsp(other,raw));
      maps.push(other);
    }
    if (site || palace) {
      loose('TEXT/'+sceneId+'.ADV');
      loose('TEXT/'+sceneId+'.TXT');
    } else {
      const caveBytes = loose('WADS/DOOM2MW.WAD'), scn = loose('SCENES/DOOM2MW.SCN');
      if (hash(caveBytes) !== CAVE_WAD_SHA || hash(scn) !== CAVE_SCN_SHA) throw Error('Changed Malentor cave sources.');
      checkCaveScene(scn);
      const cave = decodeBattlefieldWad(caveBytes);
      sceneCells(cave, decodeSceneBsp(cave, caveBytes));
      maps.push(cave);
    }
    const selected = new Set<string>();
    const texture = (name: string) => { if (name && name !== '-' && !name.includes('SKY')) selected.add(`TEXTURES/${name}.PCX`); };
    for (const map of maps) {
      for (const sector of map.sectors) if (!needsBspRings(sceneId,sector.id + (map!==wad && level ? level.sector : 0))) sectorRings(map, sector.id, true);
      map.textures.forEach(texture);
    }
    for (const name of [...scene.panorama, 'BACK05X', 'BACK05Z']) texture(name.toUpperCase());
    const actors: readonly number[] = site ? site.actors : palace ? PALACE_ACTORS : [15, 121, 130, 133, 138, 141];
    const captive=site && [569,572].includes(site.quest.type) ? site.quest.type : undefined;
    const animated = site ? site.animated : palace ? [158, 173, 209] : [227, 154, 405, 272, 197, 210, 271, 273];
    for (const type of [...animated, ...actors, ...(captive ? [captive] : [])]) {
      const enemy = actors.includes(type) || type===captive;
      const stem = (enemy ? 'HIGHRES/' : 'MEDFTRES/') + originalArtNames[type]!.toUpperCase();
      pack.animations[type] = { '0': stem + 'S0.FLC' };
      selected.add(stem + 'S0.FLC');
      if (enemy) {
        const stats = decodeAdventureAvatar(loose('SCENES/ID' + type + '.AVA'));
        // The hash-pinned ID566.AVA in Braeme has base type 136 (spectre).
        if (stats.type !== type && stats.type !== ({566:136,567:136,568:96,569:101,570:17,571:120,572:90} as Record<number,number>)[type]) throw Error('Changed expedition opponent.');
        if (site || palace) {
          for (const v of ['0','3','5','7','9']) {
            pack.animations[type]![v] = stem + 'S' + v + '.FLC';
            for (const action of type===captive?['S']:type===141?['S','W']:['S',type===15?'M':'W','A','F','D']) selected.add(stem + action + v + '.FLC');
          }
          if(type===141 || type===captive)continue;
          for (const action of ['X','Z']) selected.add(stem + action + '0.FLC');
          continue;
        }
        // The hanging variant uses the ground spider's actions after dropping.
        for (const action of type === 141 ? ['M'] : ['M', 'A', 'D', 'X', 'Z'])
          selected.add(stem + action + '0.FLC');
      }
    }
    if (site && Object.entries(site.sources).some(([id, sha]) => pack.resources[id]?.sha256 !== sha))
      throw Error('Unqualified expedition sources '+sceneId);
    if (palace && Object.entries(PALACE_SOURCES).some(([id, sha]) => pack.resources[id]?.sha256 !== sha))
      throw Error('Unqualified Rose Palace sources.');
    for (const type of new Set(maps.flatMap(map => map.things.map(t => t.type)))) {
      if (type === 1 || pack.animations[type]) continue;
      const id = 'THINGPCX/' + originalArtNames[type]!.toUpperCase() + '.PCX';
      pack.scenery[type] = id;
      selected.add(id);
    }
    if (selected.size > (level ? 448 : site ? 320 : 250)) throw Error('Expedition resource budget exceeded');
    const records = [...selected].map(id => {
      const r = catalog.records.find(r => r.id === id);
      if (!r) throw Error('Uncatalogued expedition material ' + id);
      return r;
    });
    for (const source of new Set(records.map(r => r.source))) {
      const archive = disc.file(source), sourceSha256 = hash(archive);
      if (sourceSha256 !== catalog.containers.find(c => c.name === source)?.sha256) throw Error('Changed original archive ' + source);
      const members = decodeResourceDirectory(archive);
      for (const r of records.filter(r => r.source === source)) {
        const member = members.find(m => m.name === r.id.split('/')[1]);
        if (!member || member.offset !== r.offset) throw Error('Changed original member ' + r.id);
        const b = unpackResource(member);
        put({ id: r.id, source, sourceSha256, offset: r.offset, packedSize: r.packedSize,
          bytes: b.length, sha256: r.sha256, width: r.width, height: r.height, frames: r.frames,
          resourceFlags: member.flags, file: 'raw/' + r.id }, b);
      }
    }
    pack.unsupported = site || palace ? [...scene.unsupported,
      'HD combat uses original actor profiles and art with local pursuit, attack timing and no permanent treasure.'] : [...scene.unsupported,
      'Malentor entrance inspection only: normal catalogue site 13, not a discovered or authorized campaign expedition. No party, combat, rewards or campaign effects.',
      'Inspection ends at the earlier stair and hall limits. Campaign expeditions follow the Hammer route.',
      'Exact linedef rings preserve the six column holes, steps and side passages. BSP area differences remain in sectors 56, 327, 161, 40, 55 and 70.',
      'The two scenes share a single objective. No reverse exit trigger 513 is present on the cave map.',
      'Original torch frames, palette, timing and placement are used. Native flags, distance shading, panorama projection, source movement/animation clock and audio are not retail-certified. Scenery is inspectable, not an inventory item.'];
    mkdirSync(directory, { recursive: true });
    writeFileSync(index, JSON.stringify(pack, null, 2) + '\n');
  } finally { if (!existingDisc) disc.close(); }
}
