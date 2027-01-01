import type { CharacterEditValues } from './character-editor-state';
/** Original inventory item / WAD type crosswalk. Keep individual copies, even where display names match. */
const catalog: [number, number, string][] = [
  [1, 151, 'Bowl'],
  [2, 152, 'Bucket'],
  [3, 154, 'Candle'],
  [4, 157, 'Cup'],
  [5, 159, 'Flagon'],
  [6, 160, 'Helmet'],
  [7, 161, 'Knife'],
  [8, 162, 'Plate'],
  [9, 166, 'Spear'],
  [10, 170, 'Sword'],
  [11, 318, 'Black Key'],
  [12, 202, 'Blue Key'],
  [13, 319, 'Bone Key'],
  [14, 203, 'Jeweled Key'],
  [15, 201, 'Red Key'],
  [16, 199, 'Silver Key'],
  [17, 204, 'White Key'],
  [18, 205, 'Skeleton Key'],
  [19, 320, 'Stone Key'],
  [20, 200, 'Tiny Key'],
  [21, 280, 'Amulet of Feather Fall'],
  [22, 281, 'Amulet of Speed'],
  [23, 282, 'Amulet of Striding and Springing'],
  [24, 283, 'Amulet Versus Undead'],
  [25, 284, 'Amulet of Water Walking'],
  [26, 286, 'Balm of Healing'],
  [27, 288, 'Book of Exalted Deeds'],
  [28, 289, 'Book of Vile Darkness'],
  [29, 291, 'Chime of Opening'],
  [30, 292, 'Cloak of Protection'],
  [31, 293, 'Cloak of Protection'],
  [32, 294, 'Cloak of Protection'],
  [33, 297, 'Gauntlets of Dexterity'],
  [34, 298, 'Gauntlets of Ogre Power'],
  [35, 300, 'Blue Gem'],
  [36, 301, 'Green Gem'],
  [37, 302, 'Gem of Passage'],
  [38, 304, 'Gem of Shifting'],
  [39, 306, 'Ioun Stone Pale Blue'],
  [40, 307, 'Ioun Stone Scarlet and Blue'],
  [41, 308, 'Ioun Stone Incand. Blue'],
  [42, 309, 'Ioun Stone Deep Red'],
  [43, 310, 'Ioun Stone Pink'],
  [44, 311, 'Ioun Stone Pink and Green'],
  [45, 313, 'Ioun Stone Pearly White'],
  [46, 317, 'Ioun Stone Dusty Rose'],
  [47, 321, 'Libram of Gainful Conjuration'],
  [48, 322, 'Libram Ineffable Damnation'],
  [49, 323, 'Libram of Silver Magic'],
  [50, 325, 'Necklace of Missiles'],
  [51, 327, 'Oil of Sharpness'],
  [52, 328, 'Oil of Sharpness'],
  [53, 329, 'Oil of Sharpness'],
  [54, 330, 'Oil of Sharpness'],
  [55, 331, 'Oil of Sharpness'],
  [56, 334, 'Potion of Hill Giant Strength'],
  [57, 335, 'Potion of Stone Giant Strength'],
  [58, 336, 'Potion of Frost Giant Strength'],
  [59, 337, 'Potion of Fire Giant Strength'],
  [60, 338, 'Potion of Cloud Giant Strength'],
  [61, 339, 'Potion of Storm Giant Strength'],
  [62, 340, 'Potion of Titan Strength'],
  [63, 342, 'Potion of Diminution'],
  [64, 344, 'Potion of Invulnerability'],
  [65, 345, 'Potion of Levitation'],
  [66, 164, 'Potion of Fire Resistance'],
  [67, 214, 'Potion of Flying'],
  [68, 213, 'Potion of Healing'],
  [69, 211, 'Potion of Extra Healing'],
  [70, 346, 'Ring of Feather Falling'],
  [71, 347, 'Ring of Fire Resistance'],
  [72, 349, 'Ring of Jumping'],
  [73, 350, 'Ring of Protection'],
  [74, 351, 'Ring of Protection'],
  [75, 352, 'Ring of Protection'],
  [76, 353, 'Ring of Protection'],
  [77, 354, 'Ring of Regeneration'],
  [78, 355, 'Ring of Resistance'],
  [79, 356, 'Ring of Resistance'],
  [80, 357, 'Ring of Resistance'],
  [81, 359, 'Ring of Nightvision'],
  [82, 362, 'Rod of Resurrection'],
  [83, 165, 'Scroll of Armor Enhancement'],
  [84, 363, 'Scroll of Armor Enhancement'],
  [85, 364, 'Scroll of Armor Enhancement'],
  [86, 365, 'Scroll of Armor Enhancement'],
  [87, 366, 'Scroll of Armor Enhancement'],
  [88, 368, 'Staff of Curing'],
  [89, 372, 'Vial of Holy Water'],
  [90, 373, 'Wand of Enemy Detection'],
  [91, 375, 'Wand of Fire'],
  [92, 377, 'Wand of Frost'],
  [93, 378, 'Wand of Illumination'],
  [94, 379, 'Wand of Lightning'],
  [95, 380, 'Wand of Magic Detection'],
  [96, 381, 'Wand of Flesh to Stone'],
  [97, 382, 'Wand of Secret Detection'],
  [98, 405, 'Candle of Invocation'],
  [99, 561, 'Parchment'],
  [100, 562, 'Parchment'],
  [101, 563, 'Parchment'],
  [102, 564, 'Parchment'],
  [103, 565, 'Parchment'],
  [104, 360, "Dierdrien's Ring"],
  [105, 361, "Faele's Ring"],
  [106, 370, "Gavelon's Staff of Prosperity"],
  [107, 285, 'Amulet of Inspiration'],
  [108, 383, 'Banner of Roele'],
  [109, 384, "Barazad's Tools"],
  [110, 386, "Brenna's Favor"],
  [111, 387, 'Chalice of the Dead'],
  [112, 388, 'Crown of Command'],
  [113, 389, 'State Crown of Anuire'],
  [114, 391, "Emperor's Crown"],
  [115, 392, "Farid's Coffer of the Realm"],
  [116, 393, 'Hammer of Thunder'],
  [117, 358, 'Ring of Wizardry'],
  [118, 395, 'Robes of the Masses'],
  [119, 396, 'Regalia of Empire'],
  [120, 397, 'Sielshegh Gem'],
  [121, 398, 'Sielshegh Gem'],
  [122, 399, 'Sword of Roele'],
  [123, 400, 'Sceptre of Cuiraecen'],
  [124, 401, "Corgandal's Staff of Transport"],
  [125, 402, "Nappolan's Tome of War"],
  [126, 404, "Vaubenel's Book of Fortification"],
  [127, 403, 'Torc of Splendor'],
  [128, 390, "Danica's Crystal/Scrying"],
  [129, 287, 'Tome of Mystic Mages'],
  [130, 290, 'Tome of Sorcerer Lore'],
  [131, 295, 'Tome of High Wizards'],
  [132, 296, 'Tome of Mage Lords'],
  [227, 228, 'Gold Coins'],
  [228, 229, 'Gold Coins'],
  [229, 263, 'Gold Coins'],
  [230, 264, 'Gold Coins'],
  [231, 265, 'Gold Coins'],
  [232, 208, 'Treasure Chest'],
  [233, 442, "The Gorgon's War Banner"],
  [234, 569, 'Prince Endaeral Cathbirn'],
  [235, 572, "King Tie'skar Graecher"],
  [236, 581, 'The Ioun Heart'],
  [237, 582, 'The Ioun Fist'],
  [238, 172, 'Tome of the Prince'],
];
// The last 23 records are real WAD identities, not additional kinds of wand.
const variants = new Map<number, { base: number; charges: number }>();
for (let id = 239; id <= 261; id++) {
  const base = id < 246 ? 50 : 90 + Math.floor((id - 246) / 2);
  variants.set(id, { base, charges: id < 246 ? 246 - id : 2 - (id % 2) });
  catalog.push([id, id + 429, catalog.find(([key]) => key === base)![2]]);
}
export const itemPower15 = (id: number) => variants.get(id)?.base ?? id;
export const personalItems15 = Object.fromEntries(
  catalog.map(([id, type, name]) => [id, { type, name }]),
);
export const packName15 = (i: CharacterEditValues['inventory'][number]) =>
  i.name === 'Original item ' + i.originalItemId
    ? (personalItems15[i.originalItemId!]?.name ?? i.name)
    : i.name;
export const courtRing15 = (id: number) => [104, 105, 117].includes(id);
export const nativeItem15 = Object.fromEntries(catalog.map(([id, type]) => [type, id]));
export const isPhysical15 = (id: number) =>
  !!personalItems15[id] && (id < 133 || [233, 236, 237, 238].includes(id) || variants.has(id));
export function itemSlot15(id: number) {
  if ([7, 9, 10, 116, 122].includes(id)) return 'weapon';
  if ([30, 31, 32].includes(id)) return 'cloak';
  if ([33, 34].includes(id)) return 'hands';
  if ([236, 237].includes(id) || (id >= 39 && id <= 46)) return 'ioun-' + id;
  if ((id >= 70 && id <= 81) || [104, 105, 117].includes(id)) return 'ring';
  if ([21, 22, 23, 24, 25, 107].includes(id)) return 'amulet';
}
export const carriedBook15 = (id: number) => [27, 28, 47, 48, 49].includes(id);
export const personalTome15 = (id: number) => id >= 129 && id <= 131;
export const itemCapacity15 = (id: number): number | null => {
  const variant = variants.get(id);
  if (variant) return variant.charges;
  if (id === 50) return 8;
  if (id === 82) return 2;
  if (id === 88 || (id >= 90 && id <= 97)) return 3;
  if (id === 124) return 10;
  return (id >= 21 && id <= 26) ||
    id === 38 ||
    (id >= 51 && id <= 70) ||
    id === 72 ||
    (id >= 83 && id <= 87) ||
    [89, 98, 123].includes(id) ||
    personalTome15(id)
    ? 1
    : null;
};
// Only for verified starting inventories. WINBR's charge sequences start at
// 50 and 90–97. For the Staff of Curing (88), HD follows the CD manual (§037).
export function initialCharges15(id: number): number | null {
  const uses = itemCapacity15(id);
  if (id === 50 || id === 88 || (id >= 90 && id <= 97) || variants.has(id)) return uses;
  return uses === 1 && id !== 123 ? 1 : null;
}
export const offensiveItem15 = (id: number) =>
  [24, 50, 89, 91, 92, 94, 96, 123].includes(itemPower15(id));
export const itemUse15 = (id: number) => id !== 124 && itemCapacity15(id) !== null;
export const isWarrior15 = (classes: string[]) =>
  classes.some((c) => ['fighter', 'paladin', 'ranger'].includes(c));
export function gearAllowed15(id: number, classes: string[], race: string) {
  id = itemPower15(id);
  if ([82, 88, 98].includes(id)) return classes.includes('cleric');
  if (id === 117 || personalTome15(id)) return classes.includes('wizard');
  if ([91, 92, 94, 96].includes(id)) return classes.some((c) => c === 'wizard' || c === 'bard');
  if ((id >= 56 && id <= 62) || id === 64) return isWarrior15(classes);
  if (id === 34) return classes.some((c) => c !== 'wizard' && !c.startsWith('scion:'));
  if ([10, 122].includes(id))
    return (
      race === 'cerilian-elf' ||
      classes.some((c) => ['fighter', 'paladin', 'ranger', 'bard', 'scion:Anduiras'].includes(c))
    );
  if (id === 9 || id === 116) return classes.some((c) => c !== 'wizard');
  return !!itemSlot15(id) || itemUse15(id);
}
/** Expedition modifiers only. Keep the approved sheet and XP thresholds intact. */
export function personalBonuses15(v: CharacterEditValues) {
  const held = (id: number) => v.inventory.some((i) => i.originalItemId === id);
  const worn = (id: number) => v.inventory.some((i) => i.slot && i.originalItemId === id);
  const alignment = v.alignment.toUpperCase().slice(-1);
  const priest = Number(
    v.classes.some((c) => c.classId === 'cleric') &&
      ((alignment === 'G' && held(27)) || (alignment === 'E' && held(28))),
  );
  const mage = Number(
    v.classes.some((c) => c.classId === 'wizard') &&
      ((alignment === 'G' && held(49)) ||
        (alignment === 'E' && held(48)) ||
        (alignment === 'N' && held(47))),
  );
  const heart = Number(worn(236));
  const levels = heart + 2 * Number(worn(237));
  const a = { ...v.abilities };
  if (worn(33)) a.dexterity = Math.max(15, a.dexterity + 1);
  if (
    worn(34) &&
    gearAllowed15(
      34,
      v.classes.map((c) => c.classId),
      v.race,
    )
  )
    a.strength = Math.max(a.strength, 18);
  if (held(127)) a.charisma = Math.max(18, a.charisma);
  a.strength += heart + Number(worn(39));
  a.intelligence += heart + Number(worn(40));
  a.wisdom += heart + Number(worn(41)) + priest;
  a.dexterity += heart + Number(worn(42));
  a.constitution += heart + Number(worn(43));
  a.charisma += heart + Number(worn(44));
  return {
    abilities: a,
    level: (cls: string) => levels + (cls === 'wizard' ? mage : cls === 'cleric' ? priest : 0),
  };
}
export function normalizeEquipment15(v: CharacterEditValues) {
  // Protection effects share a bonus type. Neither a second ring nor a cloak
  // stacks with the best effect. Distinct slots (e.g. shield) remain additive.
  const protections = v.inventory.filter(
    (i) => i.slot && [30, 31, 32, 73, 74, 75, 76].includes(i.originalItemId ?? 0),
  );
  const strength = (id: number) => (id >= 73 ? id - 72 : id - 29);
  const best = protections.sort(
    (a, b) => strength(b.originalItemId!) - strength(a.originalItemId!),
  )[0];
  for (const i of v.inventory) {
    const id = i.originalItemId;
    if (!id || !itemSlot15(id)) continue;
    if (protections.includes(i)) i.armorBonus = i.saveBonus = i === best ? strength(id) : 0;
    if (id === 39) i.attackBonus = i.damageBonus = v.abilities.strength % 2;
    if (id === 42) i.armorBonus = v.abilities.dexterity % 2;
    if (id === 46) i.armorBonus = i.saveBonus = 1;
    if (id === 116) {
      i.attackBonus = 3;
      i.damageBonus = 0;
    }
    if (id === 122) i.attackBonus = i.damageBonus = 2;
    if (id === 33)
      i.armorBonus =
        Math.floor((Math.max(15, v.abilities.dexterity + 1) - 10) / 2) -
        Math.floor((v.abilities.dexterity - 10) / 2);
    if (id === 34)
      i.attackBonus = i.damageBonus = Math.max(0, 4 - Math.floor((v.abilities.strength - 10) / 2));
  }
}
