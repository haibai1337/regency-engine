import type { CharacterSheet35, Reconstruction35 } from '../core/character-sheets';
import { CLASSES35, WIZARD_ACQUISITIONS35 } from '../core/character-rules35';
import { PC_REALM_SPELLS } from '../core/realm-spells';
import type { Scenario } from '../core/schema';
import { sharedCampaignModel } from './mieres-models';

export const governor = 'mieres-governor';
export const wizard = 'mieres-mhistecai';
export const eloele = 'mieres-eloele';
export const vos = 'mieres-vos';
export const nesirie = 'mieres-nesirie';

// Ruins of Empire pp.16,18. The two secular class/lineage profiles and names
// are source material. Cleric builds, allocations and individual powers are HD design.
export const interests = [
  {
    id: governor,
    name: 'Mieres',
    ruler: 'Arron Vaumel',
    bloodAbilities: ['blood-bloodmark', 'blood-detect-illusion'],
    bloodReason: 'Vaumel bargains for his shipping guild and distrusts even his own household.',
    color: '#277275',
    level: 5,
    score: 17,
    derivation: 'Brenna',
    alignment: 'NE',
    deity: null,
    domains: [],
  },
  {
    id: wizard,
    name: 'Mhistecai',
    ruler: 'Mhistecai',
    bloodAbilities: ['blood-enhanced-sense', 'blood-travel'],
    bloodReason: 'Foresight aids the governor’s rival. Travel suits her journeys to remote sources.',
    color: '#8464b2',
    level: 6,
    score: 45,
    derivation: 'Vorynn',
    alignment: 'TN',
    deity: null,
    domains: [],
  },
  {
    id: eloele,
    name: 'Eloéle of Mieres',
    ruler: 'Sarae Somellin',
    bloodAbilities: ['blood-enhanced-sense'],
    bloodReason: 'Brenna’s sight in darkness suits the hidden shrines of Eloéle.',
    color: '#933662',
    level: 5,
    score: 21,
    derivation: 'Brenna',
    alignment: 'CN',
    deity: 'Eloele',
    domains: ['Luck', 'Trickery'],
  },
  {
    id: vos,
    name: 'Vos of Mieres',
    ruler: 'Pyotr Selenie',
    bloodAbilities: ['blood-fear'],
    bloodReason: 'The war priest of Belinik inspires terror among the corsairs of Mieres.',
    color: '#ac4829',
    level: 3,
    score: 12,
    derivation: 'Azrai',
    alignment: 'CE',
    deity: 'Belinik',
    domains: ['Strength', 'War'],
  },
  {
    id: nesirie,
    name: 'Eastern Temple of Nesirie',
    ruler: 'Maire Cwillmie',
    bloodAbilities: ['blood-protection-from-evil'],
    bloodReason: 'Nesirie’s priestess wards companions as her temple protects seafarers.',
    color: '#3484bf',
    level: 5,
    score: 22,
    derivation: 'Masela',
    alignment: 'NG',
    deity: 'Nesirie',
    domains: ['Protection', 'Water'],
  },
];

function allocate(person: (typeof interests)[number]) {
  const { id, level, alignment, deity, domains } = person;
  const mage = id === wizard,
    rogue = id === governor;
  const baseAbilities = rogue
    ? { strength: 11, dexterity: 16, constitution: 12, intelligence: 14, wisdom: 10, charisma: 14 }
    : mage
      ? { strength: 9, dexterity: 13, constitution: 12, intelligence: 16, wisdom: 14, charisma: 13 }
      : {
          strength: 12,
          dexterity: 11,
          constitution: 13,
          intelligence: 12,
          wisdom: 16,
          charisma: 14,
        };
  const abilities = { ...baseAbilities };
  const increase = rogue ? 'charisma' : 'wisdom';
  const levels: Reconstruction35['levels'] = [];
  const spellbook: Reconstruction35['spellbook'] = [];
  const feats: Reconstruction35['feats'] = [];
  for (let n = 1; n <= level + Number(mage); n++) {
    const classId = mage ? (n === 1 ? 'scion:Vorynn' : 'wizard') : rogue ? 'rogue' : 'cleric';
    const hd = CLASSES35[classId]!.hd;
    const skills = rogue
      ? [
          'diplomacy',
          'administrate',
          'bluff',
          'senseMotive',
          'appraise',
          'profession:merchant',
          'lead',
          'gatherInformation',
          'hide',
          'moveSilently',
          'forgery',
        ]
      : mage
        ? [
            'knowledge:nobility',
            'knowledge:arcana',
            'concentration',
            'spellcraft',
            'knowledge:history',
            'knowledge:planes',
          ]
        : ['diplomacy', 'administrate', 'knowledge:religion', 'lead'];
    if (n % 4 === 0) abilities[increase]++;
    levels.push({
      classId,
      hpRoll: n === 1 ? hd : Math.ceil(hd / 2),
      abilityIncrease: n % 4 === 0 ? increase : null,
      purchases: skills.map((skill) => ({ skill, halfRanks: n === 1 ? 8 : 2 })),
    });
    const feat = (grant: Reconstruction35['feats'][number]['grant'], key: string) =>
      feats.push({ id: key, level: n, grant, target: null });
    if (n === 1) {
      feat('general', 'alertness');
      feat('human', 'improvedInitiative');
    }
    if (n === 3) feat('general', 'ironWill');
    if (n === 6) feat('general', 'toughness');
    if (classId === 'wizard') {
      const rank = n - 1;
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
    race: 'human-anuirean',
    culture: 'Anuirean',
    alignment,
    baseAbilities,
    abilities,
    levels,
    scionChoices: mage ? ['diplomacy'] : [],
    feats,
    guildCraft: 'craft:woodworking',
    guildProfession: 'profession:merchant',
    languages: ['Anuirean'],
    deity,
    domains,
    divineStanding: deity ? 'active' : 'not-applicable',
    spellbook,
    spontaneousSpells: [],
    choices: {},
    notes: ['HD character allocation for the Mieres campaign extension.'],
  };
  // The HD actor shares class art and gear, never the original character identity.
  const avatarId = sharedCampaignModel(id + '-regent')!.avatarId;
  const original = {
    sourceFormat: 'mieres-hd-v1',
    avatarId,
    raceCode: 4,
    classCode: mage ? 5 : rogue ? 6 : 4,
    level: levels.length,
    identity: {
      name: person.ruler,
      attributes: abilities,
      alignment: ['', 'LG', 'LN', 'LE', 'NG', 'TN', 'NE', 'CG', 'CN', 'CE'].indexOf(alignment),
    },
  };
  const itemIds = mage ? [192, 195, 203] : rogue ? [] : [204, 205, 207, 209];
  const knownRealmSpells = PC_REALM_SPELLS.filter((s) => itemIds.includes(s.originalItemId!)).map(
    (s) => s.id,
  );
  const regent: Scenario['realms'][number]['regent'] = {
    id: id + '-regent',
    name: person.ruler,
    class: mage ? 'wizard' : rogue ? 'rogue' : 'priest',
    classes: [{ type: mage ? 'wizard' : rogue ? 'thief' : 'priest', level }],
    realmSpells: knownRealmSpells,
    inventoryVerified: false,
    inventory: itemIds.map((i) => 'original-item-' + i),
    original,
    bloodline: {
      derivation: person.derivation,
      strength: person.score,
      grade: mage ? 2 : 1,
      abilities: [...person.bloodAbilities],
    },
    attributes: { command: 0, diplomacy: 0 },
  };
  const sheet: CharacterSheet35 = {
    id: regent.id,
    name: regent.name,
    completion: 'complete',
    review: 'authored-checked',
    original,
    inventory: { avatarId, verified: false, itemIds, avaClasses: [] },
    bloodline: {
      derivation: person.derivation,
      score: person.score,
      grade: mage ? 'major' : 'minor',
      abilities: [...regent.bloodline.abilities],
    },
    knownRealmSpells,
    reconstruction,
    issues: [],
    provenance: [
      {
        paths: ['name', ...(mage || rogue ? ['bloodline.derivation', 'bloodline.score', 'bloodline.grade'] : [])],
        category: 'source_verified',
        confidence: 'high',
        sources: ['TSR 3100 Ruins of Empire pp.16,18'],
        rationale: 'Named Mieres interests. Secular and wizard bloodlines follow the domain entry.',
      },
      {
        paths: [
          'original',
          'reconstruction',
          'inventory',
          'knownRealmSpells',
          ...(deity ? ['bloodline.derivation', 'bloodline.score', 'bloodline.grade'] : []),
        ],
        category: 'reconstructed',
        confidence: 'medium',
        sources: ['mieres-hd-v1'],
        rationale:
          'HD allocations and starting spells using campaign catalogue IDs. No recovered Sierra character.',
      },
      {
        paths: ['bloodline.abilities'],
        category: 'reconstructed',
        confidence: 'low',
        sources: ['TSR 3100 Ruins of Empire pp.16,18', 'RULES.TXT §234', 'CHARACTERS.md#hd-blood-abilities'],
        rationale: person.bloodReason,
      },
    ],
  };
  return { person, regent, sheet };
}
export const mieresCharacters = interests.map(allocate);
