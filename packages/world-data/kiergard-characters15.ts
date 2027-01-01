import type { CharacterSheet35, Reconstruction35 } from '../core/character-sheets';
import { CLASSES35, WIZARD_ACQUISITIONS35 } from '../core/character-rules35';
import { PC_REALM_SPELLS } from '../core/realm-spells';
import type { Scenario } from '../core/schema';
import { sharedCampaignModel } from './mieres-models';

export const markgraf = 'kiergard-markgraf';
export const resistance = 'kiergard-mournsinger';
export const drivers = 'kiergard-slave-drivers';
export const sayer = 'kiergard-sayer';

type Regent = Scenario['realms'][number]['regent'];
// TSR 3129 pp.24–25, 30, 34, 47. The numbers after the AD&D classes are
// independent of scion levels and the 3.5 advancement ledger below.
// The individual powers interpret these roles for HD.
const cast = [
  {
    id: markgraf,
    name: 'Kiergard',
    ruler: 'Onwen Späkhaert',
    bloodAbilities: ['blood-divine-wrath', 'blood-enhanced-sense'],
    bloodReason: 'The Markgraf hunts for rebels and strikes hard in person.',
    color: '#963c51',
    race: 'human-anuirean',
    culture: 'Anuirean',
    alignment: 'LE',
    derivation: 'Anduiras',
    score: 17,
    major: false,
    class: 'warrior',
    classes: [{ type: 'fighter', level: 7 }],
    seat: 'Daubreisch',
  },
  {
    id: resistance,
    name: 'Kiergiyarden',
    ruler: 'Brand Mournsinger',
    bloodAbilities: ['blood-battlewise', 'blood-courage'],
    bloodReason: 'Brand leads the forest resistance and rallies his fighters against the Gorgon.',
    color: '#207855',
    race: 'human-brecht',
    culture: 'Brecht',
    alignment: 'LG',
    derivation: 'Anduiras',
    score: 33,
    major: true,
    class: 'warrior',
    classes: [{ type: 'ranger', level: 12 }],
    seat: 'Torinaur',
  },
  {
    id: drivers,
    name: 'Slave Drivers',
    ruler: 'Skaviks Redfurrow',
    bloodAbilities: ['blood-enhanced-sense'],
    bloodReason: 'Vorynn’s foresight helps the guildmaster direct his network across Kiergard.',
    color: '#855333',
    race: 'orog',
    culture: null,
    alignment: 'NE',
    derivation: 'Vorynn',
    score: 17,
    major: false,
    class: 'rogue',
    classes: [
      { type: 'fighter', level: 6 },
      { type: 'thief', level: 7 },
    ],
    seat: 'Daubreisch',
  },
  {
    id: sayer,
    name: 'Sayer of Coullabhie',
    ruler: 'Camyrynnyd Bullahrie',
    bloodAbilities: ['blood-detect-illusion', 'blood-resistance'],
    bloodReason: 'The Sayer sees through magical veils and endures the hazards of unstable sources.',
    color: '#486aab',
    race: 'cerilian-elf',
    culture: null,
    alignment: 'TN',
    derivation: 'Reynir',
    score: 28,
    major: true,
    class: 'wizard',
    classes: [{ type: 'wizard', level: 9 }],
    seat: 'Coullibaird',
  },
] as const;

const classCodes = { fighter: 1, ranger: 3, wizard: 5, thief: 6 };
function allocate(person: (typeof cast)[number]) {
  const { id, ruler, race, culture, alignment, derivation, score, major } = person;
  const mage = id === sayer;
  const baseAbilities = mage
    ? { strength: 9, dexterity: 14, constitution: 12, intelligence: 16, wisdom: 14, charisma: 12 }
    : { strength: 15, dexterity: 13, constitution: 14, intelligence: 12, wisdom: 12, charisma: 12 };
  const abilities = { ...baseAbilities };
  const levels: Reconstruction35['levels'] = [];
  const feats: Reconstruction35['feats'] = [];
  const spellbook: Reconstruction35['spellbook'] = [];
  const progression = [
    ...(major ? ['scion:' + derivation] : []),
    ...person.classes.flatMap((c) =>
      Array<string>(c.level).fill(c.type === 'thief' ? 'rogue' : c.type),
    ),
  ];
  const training: Record<string, string[]> = {
    fighter: ['warcraft', 'lead', 'intimidate', ...(id === markgraf ? ['diplomacy'] : [])],
    'scion:Anduiras': ['lead', 'ride', 'warcraft', 'appraise'],
    ranger: [
      'appraise',
      'survival',
      'hide',
      'moveSilently',
      'spot',
      'listen',
      'lead',
      'profession:merchant',
    ],
    rogue: [
      'appraise',
      'bluff',
      'intimidate',
      'diplomacy',
      'administrate',
      'gatherInformation',
      'senseMotive',
      'craft:weaponsmithing',
      'profession:merchant',
    ],
    'scion:Reynir': [
      'knowledge:nature',
      'survival',
      'knowledge:geography',
      'handleAnimal',
      'spellcraft',
    ],
    wizard: [
      'knowledge:nature',
      'knowledge:arcana',
      'concentration',
      'spellcraft',
      'knowledge:history',
    ],
  };
  const general = ['alertness', 'ironWill', 'toughness', 'greatFortitude', 'lightningReflexes'];
  const martial = ['powerAttack', 'combatReflexes', 'blindFight', 'dodge'];
  for (const [i, classId] of progression.entries()) {
    const n = i + 1,
      rank = 1 + levels.filter((l) => l.classId === classId).length;
    const hd = CLASSES35[classId]!.hd;
    const abilityIncrease = n % 4 ? null : mage ? 'wisdom' : 'strength';
    if (abilityIncrease) abilities[abilityIncrease]++;
    levels.push({
      classId,
      hpRoll: i === 0 ? hd : Math.ceil(hd / 2),
      abilityIncrease,
      purchases: training[classId]!.map((skill) => ({ skill, halfRanks: i === 0 ? 8 : 2 })),
    });
    const feat = (grant: Reconstruction35['feats'][number]['grant'], key: string) =>
      feats.push({ id: key, level: n, grant, target: null });
    if (n === 1 || n % 3 === 0) feat('general', general.shift()!);
    if (n === 1 && race.startsWith('human-')) feat('human', 'improvedInitiative');
    if (classId === 'fighter' && (rank === 1 || rank % 2 === 0)) feat('fighter', martial.shift()!);
    if (classId === 'wizard') {
      if (rank === 1) feat('scribeScroll', 'scribeScroll');
      if (rank === 5) feat('wizard', 'extendSpell');
      const spellLevel = Math.ceil(rank / 2);
      const start = rank % 2 ? 0 : rank === 2 ? 6 : 2;
      for (const spell of WIZARD_ACQUISITIONS35[spellLevel]!.slice(
        start,
        start + (rank === 1 ? 6 : 2),
      ))
        spellbook.push({ spell, spellLevel, learnedAt: n });
    }
  }
  const reconstruction: Reconstruction35 = {
    race,
    culture,
    alignment,
    baseAbilities,
    abilities,
    levels,
    feats,
    scionChoices: mage ? ['spellcraft'] : major ? ['appraise'] : [],
    guildCraft: 'craft:weaponsmithing',
    guildProfession: 'profession:merchant',
    languages: culture ? [culture] : [],
    deity: null,
    domains: [],
    divineStanding: 'not-applicable',
    spellbook,
    spontaneousSpells: [],
    choices: {},
    notes: ['HD allocations. No Sierra character record or inferred racial powers.'],
  };
  const avatarId = sharedCampaignModel(id + '-regent')!.avatarId;
  const original = {
    sourceFormat: 'kiergard-hd-v1',
    avatarId,
    race,
    classCode: classCodes[person.classes[0].type],
    ...(person.classes[1] ? { secondClassCode: classCodes[person.classes[1].type] } : {}),
    level: levels.length,
    identity: {
      name: ruler,
      attributes: abilities,
      alignment: ['', 'LG', 'LN', 'LE', 'NG', 'TN', 'NE', 'CG', 'CN', 'CE'].indexOf(alignment),
    },
  };
  const itemIds = mage ? [192, 195, 203] : [];
  const knownRealmSpells = PC_REALM_SPELLS.filter((s) => itemIds.includes(s.originalItemId!)).map(
    (s) => s.id,
  );
  const regent: Regent = {
    id: id + '-regent',
    name: ruler,
    class: person.class,
    classes: person.classes.map((c) => ({ ...c })),
    realmSpells: knownRealmSpells,
    inventoryVerified: false,
    inventory: itemIds.map((i) => 'original-item-' + i),
    original,
    bloodline: { derivation, strength: score, grade: major ? 2 : 1, abilities: [...person.bloodAbilities] },
    attributes: { command: 0, diplomacy: 0 },
  };
  const sheet: CharacterSheet35 = {
    id: regent.id,
    name: ruler,
    completion: 'complete',
    review: 'authored-checked',
    original,
    inventory: { avatarId, verified: false, itemIds, avaClasses: [] },
    bloodline: { derivation, score, grade: major ? 'major' : 'minor', abilities: [...regent.bloodline.abilities] },
    knownRealmSpells,
    reconstruction,
    issues: [],
    provenance: [
      {
        paths: ['name', 'bloodline.derivation', 'bloodline.score', 'bloodline.grade'],
        category: 'source_verified',
        confidence: 'high',
        sources: ['TSR 3129 Havens of the Great Bay pp.24–25, 30, 34, 47'],
        rationale: 'Tabletop identities and lineages.',
      },
      {
        paths: ['bloodline.abilities'],
        category: 'reconstructed',
        confidence: 'low',
        sources: ['TSR 3129 Havens of the Great Bay pp.24–25, 30, 34, 47', 'RULES.TXT §234', 'CHARACTERS.md#hd-blood-abilities'],
        rationale: person.bloodReason,
      },
      {
        paths: ['original', 'reconstruction', 'inventory', 'knownRealmSpells'],
        category: 'reconstructed',
        confidence: 'medium',
        sources: ['kiergard-hd-v1'],
        rationale: 'HD 3.5 advancement, abilities, class art and initial equipment.',
      },
    ],
  };
  return { person, regent, sheet };
}
export const kiergardCharacters = cast.map(allocate);
