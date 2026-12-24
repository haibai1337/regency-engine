import { createHash } from 'node:crypto';
import { decodeStrings } from './strings.ts';
import type { OriginalDisc } from './disc.ts';

/** Factual retail identities, not dialogue or historical implementation. */
export const councilRealmFiles: Record<number, string> = {
  1: 'AERENWE',
  2: 'ALAMIE',
  5: 'BARUKAZH',
  7: 'BROSENGA',
  8: 'CARIELE',
  10: 'COERANYS',
  11: 'DHOESONE',
  12: 'DIEMED',
  13: 'ELINIE',
  14: 'ENDIER',
  18: 'ILIEN',
  20: 'MEDOERE',
  27: 'ROESONE',
  28: 'SIELWODE',
  30: 'TAEGHAS',
  31: 'TALINIE',
  33: 'TUARHIEV',
  34: 'TUORNEN',
};
export const councilSoundIds = {
  human: [32141, 32131, 32151, 32161, 32142, 32132, 32152, 32162, 32143, 32133, 32153],
  elf: [32144, 32134, 32154, 32164, 32145, 32135, 32155, 32165, 32146, 32136, 32156],
  dwarf: [32147, 32137, 32157, 32167, 32148, 32138, 32158, 32168, 32149, 32139, 32159],
};

/** Extends the existing importer. All copyrighted wording stays in the private asset pack. */
export function recoverCouncil(disc: Pick<OriginalDisc, 'entries' | 'file'>) {
  const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
  const textFiles = disc.entries.filter((e) => /^TEXT\/[^/]+\.(RP[0-3]|ADV)$/.test(e.name));
  const texts = textFiles.map((entry) => {
    const bytes = disc.file(entry.name);
    return {
      id: entry.name,
      offset: entry.extent * 2048,
      bytes: bytes.length,
      sha256: sha(bytes),
      text: new TextDecoder('windows-1252').decode(bytes).replace(/\x1a+$/, ''),
    };
  });
  const bytes = disc.file('STRDAT.DAT');
  const strings = decodeStrings(bytes).entries.filter(
    (s) =>
      s.id === 21 ||
      s.id === 1800 ||
      (s.id >= 3000 && s.id <= 3243) ||
      (s.id >= 3725 && s.id <= 3768),
  );
  const briefings = Object.fromEntries(
    Object.entries(councilRealmFiles).map(([realm, file]) => [
      realm,
      [0, 1, 2, 3].map((advisor) => {
        const id = `TEXT/${file}.RP${advisor}`;
        if (!texts.some((t) => t.id === id)) throw Error(`Missing original briefing: ${id}`);
        return id;
      }),
    ]),
  );
  return {
    version: 1 as const,
    briefings,
    texts,
    strings,
    sounds: councilSoundIds,
    stringSource: { id: 'STRDAT.DAT', sha256: sha(bytes), bytes: bytes.length },
  };
}
export type RecoveredCouncil = ReturnType<typeof recoverCouncil>;
