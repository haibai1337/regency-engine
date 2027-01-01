// Read-only consumer shared by the desktop shell and the private build verifier.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hdCompatibility, hdVersions } from './version.mjs';

export const format = 1;
export { engineVersion as target, hdCompatibility } from './version.mjs';
export const cardFile = 'original/unit-battlecards/manifest.json';
export const rosterFile = 'original/enhanced/battlefield/roster-cards/v1/manifest.json';
const seawardFaces = 'art/seaward/faces.png';
const palace = 'art/anuire/palace-v1.png';
// Only the original Final Beta needs these two files alongside its unmodified pack.
const originalBeta3 = '5a54389a1e5943cc227d4b84507147e36eb51fbe15753e1cef1b7a0275e5afa2';
const fixedBeta3 = '13c414eca6b4a83efae7e549ca9feddd5735efda7e45b4d6ff7886ffc0553dfa';
const hotfix = [
  [seawardFaces, 'faces.png', 2679178, 'e9cfc3ad864e85071be788c223a4bad420f239768d741861efc7ddd4b3936ef1'],
  [palace, 'palace-v1.png', 48982, 'ac26318a61dcb7f7b0aa48cedbb0554020814572819dbd24e091061ec7e740d4'],
].map(([name, file, bytes, sha256]) => ({ name, path: 'enhancements/0.9-b3-fix/' + file, bytes, sha256 }));

// Patch 1 adds these exact public web resources to both shipped Beta 3 indexes.
// The paths are installation paths relative to the portable release root.
const folio = [
  ['amulet.webp', 27738, 'f873ef485d817f9cbef91dbc61a913f8c80f46a0240e052beae9f1bd134a22f5'],
  ['astrolabe.webp', 35426, 'e5c70935b3ee4abfa5c09b079a4a3cc09a23c7d4783e43f143639810ab3259b8'],
  ['attack.webp', 11906, '98190b44773754ea132024722fc9153ecff6be1b7bc853bf2d5d903b1686c662'],
  ['axe.webp', 18842, '6f99eaa2c2c706cae39706dbb44655c1099f5fc4807afe3fa63475d8299ebbbb'],
  ['banner.webp', 20860, 'b75ce29e2b6356d26602aef0f51130db2846118e48121bf282d90af9d29f874f'],
  ['blood-ruby.webp', 23872, 'c0836d951d90f7f2ecb8ae14c77d69fa86dd7b7f29dc177df4e98a2d87a07c7b'],
  ['bloodline.webp', 139618, '2d5952f5a547a6cae7303fe90e18bb30793235d732b151b47e6c9bd236869d51'],
  ['bloodstone.webp', 56456, '8ffbb7c0517da1549ef8615bfc3c1f0c46caf090edff604497549746d89b9325'],
  ['blue-ring.webp', 28416, '6a883d5ab02c1932732ffe537f40ebb6d2b47115fc080dda5154d659ac754ac8'],
  ['brown-tab.webp', 36370, '4c906518937faac6c9244d79a562cee471b73748f20427ebfa8a19800ba05549'],
  ['chalice.webp', 20138, '0dd5dffcd6aa985ceb2abe815aa064bd4baf49517523fa6709dc6a9533dcd441'],
  ['charisma.webp', 12834, '5fc8984054534c3dd24799e6a673727399e9dc82754ae9e9756e9e876de73c9b'],
  ['cloak.webp', 23822, '380c91510f354331d6585f691679f3fee8c185bd60a9205cd79b195897ef0b23'],
  ['codex.webp', 480676, '88e5328825e26ef88a992c7d473a451c63c1e21bd1c5da1c5d2565ae1827995e'],
  ['coffer.webp', 24626, '9b4b90aa931b6d82a4868f75fa2c0571ed686f6b196f28b2478106e3af640b69'],
  ['constitution.webp', 10556, '0f8bcccc059d42f321cb0e8481c417db251fc0b3870158a37f8b6e0cf3c71c61'],
  ['crown.webp', 30074, 'd954e9e0c1e27f2bcd225a28922e7a15d9c6ed9a39c59de6683afc8da6cccce5'],
  ['crozier.webp', 17284, '73056b680853a56818ef4d85de841f804e977eacfcc2973494bad2df7634a3ee'],
  ['crystal.webp', 19976, 'a6e054a40cc6d10bcf222bec607d3408637c93f5fec38abe93366b44056d42b2'],
  ['dagger.webp', 15408, '9ad9a51f46a9ce87039e75fb39294be239a80b05f554d5ccc883748b946ce02b'],
  ['defense.webp', 10662, '5539d6661ef2ec97358ce4c7777cf450d331ffcfd0875132065215e19b96687b'],
  ['dexterity.webp', 9674, '4cf1d8d3a1009f7514e473b4cbce992a2d7a45b621c20ba9a00dde7c578bcd84'],
  ['emerald-ring.webp', 27308, 'e4a8121029489341cf161dfd4c3e9c011b502dd421ed7cdb79814b8e4a29601e'],
  ['flanged-mace.webp', 12966, '030747cbca92abb3a76c870991873768a1796fe67d419b8ad881426efc6e8b09'],
  ['flourish.webp', 28490, '2e8de516be21177aa7d18180c671d771d396f6a90c443b82474e2b053fc7fa07'],
  ['gloves.webp', 27844, '2fec235f198fe39ee474249229f728e689ec9c8cc06ca14c599b963deb64fef5'],
  ['hammer.webp', 18116, '55514c34a6edc3815fed9061f98a4cffa37969f0fe238dad30d75ad720379470'],
  ['healing.webp', 19916, 'acaf4b9fd22dcb68c99c807823783920dcc096b8b00e258b5e7d9fb8e5bbb532'],
  ['hide.webp', 22734, '98a9cbdb9734df63f56ef4361eee7850554ca4e55f1722d6daa25fe127117b41'],
  ['ink.webp', 8952, 'a857f481cf949c4fdf2b2ff357475d2971356f459f12b27a92d89778bebe62a8'],
  ['intelligence.webp', 10700, '28fa8ed6b3f5280ccdddebee7eabbdb6bcc5a3e1db37f623f7d8dfd7bdcfbb28'],
  ['ioun-red.webp', 17226, 'cb5b072b9fcf99f41d9cd91e5afda96d77188d581808a268703e5fe38fa49af6'],
  ['key.webp', 18546, 'faa48b7d222862545f4d667a6ddf6349a291389fac6048ddbf7d155e4af8cba0'],
  ['leather.webp', 110224, '5e9646700b4e4c7b6e98a7030b0433bd782e046ce3b382a87e4baa965a268c86'],
  ['libram.webp', 23082, 'dbf5e7828c9f01908fe1ef6a80f847bda707c67f62a7dedf6713c670fcaf7719'],
  ['loggia.webp', 156634, 'd220a3bdfd41c03bca57bee0d4588a5886a21cecea3774306dddd836f37e0811'],
  ['mace.webp', 14066, '21ecf210e1db0d88ce6011680816aaafa8ae8486c6c1d0b14e21d57c3bd461f2'],
  ['magic.webp', 11562, '191ef611b1f5bfbe996a849bab84bff85968e2760f14fa5d0bf2a3324c801c17'],
  ['mail.webp', 30766, 'b61f5c6b9dc5a74994bef0b87c67a9994ae7ac3f9bb5ad4a617c247af931e688'],
  ['medallion.webp', 15892, 'dd286091391c2e2029c34076ab491411a6ba0fae72c327afa67371b197dce2f0'],
  ['necklace.webp', 25184, '985fabb706c63f97b3d18deddcb31c4da7deee56da9ad971f5286205b4eff5b5'],
  ['orb.webp', 23766, 'a69ad35957a7cbe7c6febfe600d49eaf9456e5c051dcc6973eafec947dd363a1'],
  ['plate.webp', 24910, '54e9fadb7539b965d945e4e1c38e50504cff2895fc8085f427bfad143c951bc9'],
  ['portrait-frame.webp', 110006, '010fde8424935ed65793acd06fa188ba955bf1f1c1aba5ed0025d8a6c29ca389'],
  ['potion.webp', 19644, 'fcddf33a2ac3a54e7a6887ac4664ee10436c4b151c7f720a40fad6afcbe73997'],
  ['purse.webp', 10642, '57c4f156bf49e21234bea591231a0a55e98d4ad3b7f75c1cab5d88b00bd402d9'],
  ['realm.webp', 12476, '549744457528ceaf97782f4e15a009b0dad5eb4e618e0678fbde03116096488a'],
  ['red-tab.webp', 38266, '46c8b740d7c4fa4f29416b87410f10c256406c7ffdfef1f4a1fcdf4738349621'],
  ['robes.webp', 21588, 'f4d1c09a5fbe5d867e93e7d2edc78c4fc242a8fc3cb9d4e7a96f4c753ce791f3'],
  ['ruby-ring.webp', 26566, 'd20b3cf81dd88a99c3e6f4c5b81d7171f8e70ea5da7b2393284f70bd6bc54074'],
  ['sceptre.webp', 15794, '8c0bfac8db35ef04ec272235d0357d745dc001cf952dfff5a4df655a13562b8f'],
  ['scroll-blue.webp', 17674, 'ffe6b11cd0694e49625e6c42a3a878af9b06ebed4a31f9d5d441f9cc5f9ea8ea'],
  ['scroll-red.webp', 18248, '287e4a1fa400ae38b147dd7d20612cf96fc632e665a908f3ab205c0fdc8e3aa1'],
  ['scroll.webp', 23874, 'b774310040c7a02b37763736405b603eb12decdaf1f1263f3677830b6cf58de1'],
  ['spear.webp', 8384, 'be8f8e70c620811e350d378243fb03eec4a6e3ab5073685164afed6c7b1f1b5d'],
  ['staff.webp', 12436, '853a38ff4863783f75e3f1d52b0f328dfac7f9c1dfe76b9257cd45f5fe0a1125'],
  ['strength.webp', 10400, '4a8cadf9e48245ea8de0a5498f22d28cd1a664b4e266a8479b584d5cb1ff548f'],
  ['sword-item.webp', 17830, 'c60044e996dab5d8c8692f52a84c577f6ba3af6b2b161ba63c52fc51c25b0671'],
  ['sword.webp', 39108, '3f54aac11e7afbf1016876e05080a8856519ae210baf1a90fc17a652f7167741'],
  ['tome.webp', 28460, '06c8e93eae1037bd3ff5f703a156697041d895fef68b0757c13dd0d75515f22e'],
  ['vellum.webp', 101832, 'af832fafd7849724676826a35bd2c69ad3595feb671b88a59494e606cd77ccd8'],
  ['walnut.webp', 97902, '6dd2c13c0c89edb044ad92cb48c2c73c5eb8c66e437ea433f906e4ea5dbae721'],
  ['wand.webp', 12782, '50db4171299fc66d6a2f45a4383870df1906eea8308eba8ea127fe1cc499212d'],
  ['wisdom.webp', 11590, 'e1d4b050c9283dda5ca82aed2691d7f41f6366ff835dbae736468d9a5560a24f'],
].map(([file, bytes, sha256]) => ({
  name: 'art/character15/' + file, path: 'enhancements/0.9-b3.1/character15/' + file, bytes, sha256,
}));
const folioNames = new Set(folio.map(row => row.name));
const patch1 = [
  ...folio,
  {
    name: 'enhancements/council-briefings-hd.json',
    path: 'enhancements/0.9-b3.1/council-briefings-hd.json',
    bytes: 12875, sha256: '52d9c7cbd3093c3212ab5424dab592cdb313fd31d0fd9049df499ec4a90c48c9',
  },
];
export const patchAssets = [...hotfix, ...patch1];
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const revisionOf = (registry, matrix, entries) =>
  sha256(JSON.stringify([format, hdCompatibility, 'BIRTHV10', registry, matrix, entries]));
const digest = /^[a-f0-9]{64}$/;
export class PackError extends Error {
  constructor(cause) {
    super('HD.pack is missing, damaged or incompatible.', { cause });
  }
}

export function hdPath(name) {
  return (
    typeof name === 'string' &&
    name.length < 280 &&
    name.split('/').every((part) => /^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(part)) &&
    (name === cardFile ||
      name === rosterFile ||
      name === seawardFaces ||
      folioNames.has(name) ||
      /^enhancements\/[\w-]+\.json$/.test(name) ||
      /^(?:art\/(?:anuire|branding)\/|original\/(?:enhanced\/|unit-battlecards\/approved\/)).+\.(?:png|webp|frame\.svg)$/.test(
        name,
      ))
  );
}

export function openHD(file, supplementsFolder = dirname(file)) {
  let db;
  try {
    const size = statSync(file).size;
    db = new DatabaseSync(file, { readOnly: true, allowExtension: false });
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA cache_size=-2048');
    const one = (q) => Object.values(db.prepare(q).get())[0];
    if (
      one('PRAGMA user_version') !== format ||
      one('PRAGMA page_count') * one('PRAGMA page_size') !== size ||
      one('PRAGMA freelist_count') !== 0 ||
      db
        .prepare("SELECT name FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name")
        .all()
        .map((row) => row.name)
        .join() !== 'assets,header,payload'
    )
      throw Error('Invalid container');
    const meta = db.prepare('SELECT * FROM header').get();
    if (
      meta.target !== hdCompatibility ||
      meta.profile !== 'BIRTHV10' ||
      !digest.test(meta.matrix) ||
      !digest.test(meta.registry) ||
      one('SELECT count(*) FROM header') !== 1
    )
      throw Error('Unsupported presentation');
    const entries = db.prepare('SELECT id,name,bytes,hash FROM assets ORDER BY id').all();
    const index = new Map();
    for (const row of entries) {
      if (
        !hdPath(row.name) ||
        index.has(row.name) ||
        row.id !== index.size + 1 ||
        !Number.isSafeInteger(row.bytes) ||
        row.bytes < 1 ||
        row.bytes > 64 * 1024 * 1024 ||
        !digest.test(row.hash)
      )
        throw Error('Invalid asset index');
      index.set(row.name, row);
    }
    if (
      revisionOf(meta.registry, meta.matrix, entries) !== meta.revision ||
      ![
        cardFile,
        rosterFile,
        'enhancements/art-selections.json',
        'art/branding/birthright-logo-hd.png',
        'original/enhanced/menu-relief.webp',
      ].every((name) => index.has(name))
    )
      throw Error('Incomplete asset index');
    const extra = new Map();
    const supplements = meta.revision === originalBeta3 ? patchAssets :
      meta.revision === fixedBeta3 ? patch1 : [];
    for (const asset of supplements) {
      const { name, bytes, sha256: hash } = asset;
      const relative = asset.path.slice('enhancements/'.length);
      let path = join(supplementsFolder, relative);
      // Older portable installs can keep the original hotfix beside HD.pack.
      if (hotfix.includes(asset) && !existsSync(path)) path = join(dirname(file), relative);
      if (statSync(path).size !== bytes) throw Error('Incomplete update: ' + name);
      const data = readFileSync(path);
      if (sha256(data) !== hash) throw Error('Damaged update: ' + name);
      extra.set(name, data);
      index.set(name, { name, bytes, hash });
    }
    if (!patchAssets.every(({ name }) => index.has(name))) throw Error('Incomplete HD presentation');
    // Use the standalone order and IDs even when the base predates some files.
    const revision = supplements.length ? revisionOf(meta.registry, meta.matrix,
      [...index.keys()].sort().map((name, i) => {
        const { bytes, hash } = index.get(name);
        return { id: i + 1, name, bytes, hash };
      })) : meta.revision;
    const fetch = db.prepare('SELECT data FROM payload WHERE id=? AND length(data)=?');
    function read(name) {
      try {
        if (extra.has(name)) return new Uint8Array(extra.get(name));
        const { id, bytes, hash } = index.get(name);
        const row = fetch.get(id, bytes);
        if (!row || sha256(row.data) !== hash) throw Error('Corrupt HD asset ' + name);
        return row.data;
      } catch (error) {
        throw new PackError(error);
      }
    }
    return {
      meta,
      revision,
      version: hdVersions[revision],
      index,
      supplements,
      read,
      check() {
        if (
          one('PRAGMA integrity_check') !== 'ok' ||
          one('SELECT count(*) FROM payload') !== entries.length
        )
          throw Error('Invalid HD payloads');
      },
      close: () => db.close(),
    };
  } catch (error) {
    db?.close();
    throw new PackError(error);
  }
}
