/** Wire contract only. Combat replay does not import the campaign engine or private scenario. */
import { z } from 'zod';
import { characterEditValuesSchema } from './character-editor-state';
import { canonicalOverlayEqual, overlayFingerprint } from './overlay-fingerprint';

const editor = characterEditValuesSchema.shape;
const id = z.string().regex(/^[a-zA-Z0-9:/_-]{1,100}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const integer = z.number().int().safe();
const count = integer.nonnegative();
const positive = integer.positive();

// SHA-256 of each complete qualified Anuire opening. No private records in replay code.
const referenceDigests = new Set<string>([
  '07bb0ee9dbe72cad0cb9c4c7895174c6e739515b1218540d01eeb30312e6c4cb', // 001
  'd9c4c520fadec7252ea322db5cd2bf219592777234b48c6cef7fa7b7ac524d7c', // 002
  '85fd5fa87d69dcf718df6d0151ed8187ba474c334d98c0ab6e29bcaab996f45d', // 003
  '97c2fa71b635a1286b2237e57a5176d064912023d5bdb2b6b2c53e2254a28ee6', // 004
  '993e07041bb83956872ff55f3722efd1d94916ec30069a52d022f5c705771c23', // 008
  '102a836b694a1a18f4f83147e3a261de6f10c31a5239f80883531b286c646fb6', // 009
  '8e1840421068d8c7bee84edf6f33dd883eb6e86395aec2243debfd71d438e2a8', // 010
  '4b911ef88691403249e71416dfdc517344a782741ac85b35a9b00f0f1f3c8dca', // 011
  '45900e33233f49de79cce7244892923fe6f23f36f19e01dc83d94d71229deb47', // 013
  'c0b696ff0e04444dd5698194694a87ecd9d66c598e12f9ecf7185a2091b9e08f', // 014
  '35d50b857a41ec56306e64d84118e5d22ab5cbc8afc728bafde354d91438a1ed', // 015
  '70b44a109feef25dc6ff3bd1b60d432dc6f78c8540b8bd16bfc1f562d9069ef3', // 016
  '5e6211d4373068bafbd902855d3263024dfb3e605a56d04e3001687bc55c79a8', // 017
  '7dca296024cfc296d8b42e3ed519e8b77f6d245db648cbe49a6443fa5879975a', // 018
  'dba00084d0233b5013088b30d1ff374e22f9887208cf8d635514bf5164725678', // 019
  '66e91714ac16ac1e18264addb6ca17d8b16c5faac793f25a93eee1ee7e319d70', // 020
  'b97d978467e07bdf2f1e0d0d1ad8aef953ab4ecb76efffa6beda88bcb3b8623a', // 021
  '1cdc0c4b8d8a5b78b475631e99e05e48360c98b5130506b7cf8c4c946a586e8e', // 022
  'ab0f82d5dce463744fe5424d6cb063f9848398383d6c3a0c7c9046ee86a6d056', // 023
  '63137ed21541d715695320ddb7fcf2027ab194b8db9b56ac651fe598e22520f9', // 024
  '36d84178584f41f0f208a6568c236f16187f19e39717128c022c66ca431ee249', // 025
  '6356662437127e87b49a8552e9f130014026726466f74ca6bde9da35b87d6bd4', // 026
  '520acfac37f4f571749d0bab265bed64038392191f625106f9decbbe322a9d94', // 027
  'ad7439c4e1797532f1c166c063a7a013c6cdd53abda7968111f0503ee43708f2', // 028
  '0a7a46d16b6604675c24aab99004b890a2edb9ebb7d49a7d2dc10fd255bff0c7', // 029
  '541f927ea096cb4587893ec218589d1ee75421a5ce17297ad196d33f2e2f3010', // 031
  'f7e9c0c14fdb73bc6b408b5720feb0bb0f68263a8d895fc4bd4e4fb7001c0a2e', // 032
  '39f468ee8a708dfed9f26986a57a1ee1fe9df0c31b2749dd693c5078b648cdaf', // 033
  '1e48f2d392075bc19193fcd59a1dd010cb9a5e2fe1e01419886b861c457a6f38', // 034
  '174c9593c31d06a688ced01c8dadde55e6cc0228d7bf095be95c8081e7d01fe5', // 035
  '3509f04a1a8949253476e6b22bacbd364b4422836a1c5fcf9ea4875a3db6c978', // 036
  '1d6bed9107a4839dd8685dfc5832ddbdaeabda355493baa76474f503b5c60b7a', // 037
  '4bccf6b36c4a9509fa432774732e9f9558e246f22a8766863fa9ca881a0473db', // 039
  'cd7227692e5934dab6f746be2a6e655828b38c88e0e89d9cfdae096e5a04eb7c', // 040
  '5d5512dd883f5fd35e08da128b4a8557b0e35052ccbf9b445d862e930e37191e', // 041
  '3aa43c6959875f346ba8f56ef8a030e4945cca51c5dac0111010d98da3ef6ba0', // 042
  'c0471b46f044e1d0150fd1755eebf35c731008ba9e801a5f4dd7cf03ec6ab78a', // 047
  '231bc95d74f3331071396110eb6c82e22f195a8fb300a2032ea0253fb5bcdad0', // 049
  '4f7e5a3b730364588fa264c0108fff28215a5cb50b2824823791ad7b41f88f86', // 050
  '791eea1cd5cf4588f9c76825f1d54c729b95d6d692c37056651e6a04e53a63e4', // 051
  'f4add8c572d04e321883ec519f43b8aa3387eebad2803461041b32938fdb0093', // 052
  '7552fa45aef265117689e38d4f17366fd7275bc37afeec1adb24893ea6a58be7', // 053
  '28fcf48021b321821ff1c2c38b627d3ae7891068451ffc0ec83edda0d32f6e7c', // 054
  '06245f474db6386e39e06764454ad0740c6992dcbdb3186eba0950df93c40a64', // 055
  '12a02446125c06559bbba83b6466a177c64e46233321834d0fe370c51f5d6c11', // 056
  '1f43419317b39233738c736ebed34a09f8dfee07b5fab84c8335055914889315', // 057
  'e3d38a86ad48e45fefe6f1766d8f1f1e2e40cdd52c35e94a1d5516b558e23f2d', // 059
  'ae625ea51264fffba0a3358545e9fdc94c8528fef5ba73e7db4cd2e095dcef4c', // 060
  '56cf8001dd2a796fbcadc91843540b00acb646d87321476d05449ab5e0bbd936', // 061
  'bd3ba4cd9a9f8b10b4272428b93f6e267c05d3e5cc23945b7ef9b4358d5b17cc', // 062
  'b995966d1bda558a29e91f7fda7f8f350ea5ffdcaf5d03d8dba6045ec523851e', // 063
  'b613be482e8a9f148922587a5f0987d55f672899fe864234949ecdcd6f1cffc9', // 065
  '6283ba9b70bb4290fcd94cf07e52c1e6a31bda5b162dbc65fd769441bd505eb2', // 066
  '509ace57ff18652ed22db750f76125b7a25985e206e288d37065514df46bec2b', // 067
  '9cb20a3dd4cb87d692fe264d1c1b91041007f8b39d8f8cb9c4b97119325aa7f4', // 068
]);

const character = z.strictObject({
  version: z.literal(1),
  origin: z.enum(['reference', 'campaign']),
  scenarioFingerprint: digest,
  turn: positive.nullable(),
  editorRevision: count.nullable(),
  id,
  name: editor.name,
  role: z.enum(['regent', 'lieutenant', 'commander']),
  realmId: id,
  armyId: id.nullable(),
  deploymentId: id,
  provinceId: id,
  avatarId: positive,
  officerIcon: count.nullable(),
  race: editor.race,
  classes: z.array(id).max(32),
  level: positive,
  wizardLevel: count,
  priestLevel: count,
  bardLevel: count,
  paladinLevel: count,
  rangerLevel: count,
  innateCasterLevel: editor.innateCasterLevel,
  abilities: editor.abilities,
  bloodline: editor.bloodline,
  leadershipBonus: integer,
  hpAuthority: z.enum(['ava-reference', 'racial-ledger', 'character-editor', 'reviewed-opening']),
  currentHP: positive,
  maximumHP: positive,
  armorClass: integer,
  melee: integer,
  ranged: integer,
  saves: z.strictObject({ fortitude: integer, reflex: integer, will: integer }),
  originalXP: count.nullable(),
  earnedXP: count,
  inventory: editor.inventory,
  inventoryOverride: editor.inventoryOverride,
  spellbook: editor.spellbook,
  knownSpells: editor.knownSpells,
  preparedSpells: editor.preparedSpells,
  fingerprint: digest,
});
export type TacticalCharacter = z.infer<typeof character>;

/** A campaign hash protects replay integrity. Only a fresh projection from the actual
 * campaign can prove ownership or eligibility for a later return. */
export const tacticalCharacterSchema = character.refine((value) => {
  const { fingerprint, ...body } = value;
  if (
    value.currentHP > value.maximumHP ||
    new Set(value.inventory.map((i) => i.id)).size !== value.inventory.length ||
    overlayFingerprint(body) !== fingerprint
  )
    return false;
  if (value.origin === 'reference') return referenceDigests.has(fingerprint);
  return (
    ((value.hpAuthority === 'character-editor' && (value.editorRevision ?? 0) > 0) ||
      (value.hpAuthority === 'reviewed-opening' && value.currentHP === value.maximumHP)) &&
    value.armyId !== null &&
    value.editorRevision !== null &&
    value.turn !== null
  );
}, 'Unqualified tactical character or altered opening snapshot');

export function validateTacticalCharacter(value: unknown): value is TacticalCharacter {
  try {
    const parsed = tacticalCharacterSchema.safeParse(value);
    return parsed.success && canonicalOverlayEqual(value, parsed.data);
  } catch {
    return false;
  }
}
