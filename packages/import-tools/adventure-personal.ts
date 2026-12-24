import { parseAvatarText } from './campaign.ts';

/** Bounded, read-only extension of the existing AVA decoder. Keep every value/offset. */
export function decodeAdventureAvatar(bytes: Uint8Array) {
  if (bytes.length > 8192) throw Error('Adventure AVA exceeds budget');
  const identity = parseAvatarText(bytes);
  const text = new TextDecoder('windows-1252').decode(bytes);
  let offset = 0;
  const fields = text.split('\n').flatMap((raw, i) => {
    const value = raw.replace(/#.*/, '').trim(),
      at = offset;
    offset += raw.length + 1;
    return value ? [{ index: 0, line: i + 1, offset: at, value }] : [];
  });
  fields.forEach((f, index) => (f.index = index));
  if (fields.length < 27 || fields.length > 64) throw Error('Unsupported personal AVA field count');
  const integer = (i: number) => {
    const n = Number(fields[i]?.value);
    if (!Number.isSafeInteger(n)) throw Error('Invalid personal AVA field ' + i);
    return n;
  };
  const dice = (i: number, count: number) => {
    const values = [...(fields[i]?.value ?? '').matchAll(/\(\s*(-?\d+)\s+(-?\d+)\s+(-?\d+)\s*\)/g)];
    if (values.length !== count) throw Error('Invalid personal AVA dice');
    return values.map((m) => {
      const d = { count: Number(m[1]), sides: Number(m[2]), bonus: Number(m[3]) };
      if (
        !Object.values(d).every(Number.isSafeInteger) ||
        d.count < 0 ||
        d.count > 128 ||
        d.sides < 0 ||
        d.sides > 1000 ||
        Math.abs(d.bonus) > 10000
      )
        throw Error('Personal AVA dice exceed bounds');
      return d;
    });
  };
  return {
    identity,
    fields,
    type: integer(1),
    armorClass: integer(15),
    armorType: integer(16),
    weapon: integer(17),
    morale: integer(18),
    fullHP: integer(19),
    thac0: integer(20),
    damage: dice(21, 2),
    hitDice: dice(22, 1)[0]!,
    xp: integer(23),
    attacks: integer(26),
  };
}

/** Retail help's personal monster table; no military ratings enter this decoder. */
export function decodeGoblinHelp(bytes: Uint8Array) {
  if (bytes.length > 300000) throw Error('Adventure help exceeds budget');
  const text = new TextDecoder('windows-1252').decode(bytes),
    start = text.indexOf('^#246Monster Table'),
    end = text.indexOf('^#180', start),
    offset = text.indexOf('Goblin Guard\t', start),
    row = text.slice(offset, text.indexOf('\n', offset)).trim(),
    columns = row.split(/\t+/);
  if (
    start < 0 ||
    offset < start ||
    offset >= end ||
    columns.join('|') !== 'Goblin Guard|6|1|19|1|2-7|none|15'
  )
    throw Error('Unqualified retail Goblin Guard table');
  return {
    section: 246,
    offset,
    row,
    armorClass: 6,
    hitDice: 1,
    thac0: 19,
    attacks: 1,
    damage: { count: 1, sides: 6, bonus: 1 },
    resistance: 'none',
    xp: 15,
  } as const;
}
