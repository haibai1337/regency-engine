import { z } from 'zod';
import records from '../world-data/pc-units.json';
import pacts from '../world-data/monster-units15.json';

// WINBR 0x8322D and 0x83451. Equality breaks a hold on either side.
export function hasFieldMajority(strength: number, opposing: number) {
  return strength > 4 * opposing;
}

// WINBR troop records in icon order. The military type and optional linked figure
// are different identifiers. A missing link never substitutes another troop type.
const militaryTypes = [
  23, 22, 20, 24, 28, 554, 555, 25, 21, 55, 551, 556, 58, 552, 44, 42, 553, 39, 38, 49, 47, 48, 121,
  122, 33, 34, 35, 32, 29,
] as const;
const links = [
  631, 630, 628, 632, 635, -1, -1, 633, 629, 636, -1, -1, 638, -1, 643, 642, -1, 639, 640, 647, 645,
  646, 122, 651, 653, 649, 650, 654, 656,
] as const;
const classes = ['Swords', 'Shield', 'Flag'] as const;
const labels: Record<number, string> = {
  13: 'Mercenary Pike',
  15: 'Elven Infantry',
  16: 'Elven Archers',
  17: 'Elven Cavalry',
  18: 'Dwarf Infantry',
  19: 'Dwarf Bowmen',
  27: 'Spiders',
  28: 'Hellhounds',
  29: 'Wyvern',
};
const bonuses = [
  'nobonus',
  'vs-cavalry',
  'missile-vs-cavalry',
  'vs-pikes-irreg',
  'melee-vs-pikes-irreg',
  'pikemen',
  'ignore-rf-by-magic',
  'ignore-rf-except-magic',
  'ignore-terrain',
] as const;
const rating = z.number().int().nonnegative();
const troop = z.object({
  icon: z.number().int().min(1).max(29),
  name: z.string().min(1),
  move: rating.positive(),
  defense: rating,
  melee: rating,
  missile: rating,
  charge: rating,
  morale: rating.min(1).max(3),
  bonus: z.enum(bonuses),
});

function profile(record: z.infer<typeof troop>, index: number) {
  const { icon, name, ...stats } = record;
  const militaryType = militaryTypes[index]!;
  const pact = pacts.units.find((p) => p.icon === icon);
  if (icon !== index + 1 || (pact && pact.nativeType !== militaryType))
    throw Error('Tactical roster identities changed');
  const classIndex = [17, 22, 23, 28].includes(icon) ? 0 : [19, 20, 26].includes(icon) ? 1 : 2;
  // Full rows, without the ultra-low-memory row reduction. In the executable
  // 25/29 fall through to ordinary strength. Their 1.5 pact art stays single.
  const rows = [27, 28].includes(icon) ? 1 : icon === 7 ? 2 : 3;
  const columns = rows === 1 ? 6 : [2, 6, 8, 15, 18, 24, 26].includes(icon) ? 7 : 5;
  const link = links[index]!;
  return Object.freeze({
    icon,
    label: labels[icon] ?? name,
    militaryType,
    link,
    nativeType: link === -1 ? militaryType : link,
    ...stats,
    classIndex,
    combatClass: classes[classIndex],
    bonusStringId: 2240 + bonuses.indexOf(stats.bonus),
    mounted: [8, 9, 14, 17, 22].includes(icon),
    irregular: icon === 4 || icon === 12,
    healthy: rows * columns,
    rows: pact?.formation.rows ?? rows,
    columns: pact?.formation.columns ?? columns,
  });
}

export type CombatProfile = ReturnType<typeof profile>;
const entries = z.array(troop).length(29).parse(records).map(profile);
type ProfileIndex = Record<number, CombatProfile> & Record<1 | 3 | 9, CombatProfile>;
export const COMBAT_PROFILES = Object.freeze(
  Object.fromEntries(entries.map((p) => [p.icon, p])) as ProfileIndex,
);

/** Immunity suppresses the forced movement check, never the damage itself. */
export function resistsCombatMorale(icon: number, cause: 'military' | 'magic') {
  const bonus = COMBAT_PROFILES[icon]!.bonus;
  return cause === 'magic' ? bonus === 'ignore-rf-by-magic' : bonus === 'ignore-rf-except-magic';
}
