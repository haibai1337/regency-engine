import { casting35, spellEntitlement35, type CharacterSheet35 } from '../../../packages/core';
import type { OriginalInventoryItem } from './inventory-data';

/** The existing recovery registry supplies identity; this is its runtime shape, not a spell catalogue. */
export interface OriginalSpellMapping {
  itemId: number;
  sourceTableIndex: number;
  type: 'WIZARD' | 'PRIEST';
  level: number;
  where: string;
  confidence: string;
}

export const PREPARATION_UNAVAILABLE =
  'Prepared quantities and remaining uses are unknown in the Sierra catalogue. Use the personal Spellbook to prepare Adventure spells.';

/** Verified Sierra formatting directives used by recovered text; do not expose control codes. */
export function sierraPlainText(value: string) {
  return value.replace(/\^[FCW]\d+|\^N/g, '').trim();
}

export function sourceSpellDetail(item: OriginalInventoryItem, spells: OriginalSpellMapping[]) {
  const spell = spells.find((s) => s.itemId === item.itemId);
  if (item.categorySymbol === 'IC_SPELL')
    return spell
      ? `${spell.type === 'WIZARD' ? 'Wizard' : 'Priest'} ${spell.level} · ${spell.where
          .split('|')
          .map((s) =>
            s.trim() === 'SCENE'
              ? 'adventure'
              : s.trim() === 'BATTLE'
                ? 'battle'
                : 'context unverified',
          )
          .join(' / ')} · source-supported mapping; prepared uses unknown`
      : 'Ordinary spell · level and context unverified · prepared uses unknown';
  if (item.categorySymbol === 'IC_REALM_SPELL')
    return 'Realm spell · inspect here; cast through the domain Realm Spell action';
  if (item.categorySymbol === 'IC_BLOODAB')
    return 'Blood ability · separate from spells · active effects unavailable here';
  return null;
}

/** Approved authored facts only. Ownership/masking is enforced by inventoryModel before calling. */
export function characterMagicDetails(sheet: CharacterSheet35) {
  const casting = casting35(sheet);
  if (!casting.approved) return null;
  return {
    casting,
    spellbook: sheet.reconstruction?.spellbook ?? [],
    spontaneous: sheet.reconstruction?.spontaneousSpells ?? [],
    prepared:sheet.editorValues?.preparedSpells ?? [],
    known:sheet.editorValues?.knownSpells ?? [],
    bloodline: sheet.bloodline,
    realm: sheet.knownRealmSpells.map((id) => ({ id, ...spellEntitlement35(sheet, id) })),
  };
}
