import { isPhysical15,personalItems15, characterItems15, strategicItemCharacter15, isBirthright15Campaign, character35 } from '../../../packages/core';
import type { CharacterOverlays35, Scenario, StoredCampaign } from '../../../packages/core';
import { characterStatusModel, type CharacterStatusTarget } from './character-status-data';
import { characterMagicDetails } from './spellbook-data';
import { bloodDescription15, bloodIds15 } from '../../../packages/core/blood-abilities15';

export const INVENTORY_CATEGORIES = [
  { id: 'IC_MUNDANE', label: 'Items' },
  { id: 'IC_MAGITEM', label: 'Magic Items' },
  { id: 'IC_SPELL', label: 'Spells' },
  { id: 'IC_REALM_SPELL', label: 'Realm Spells' },
  { id: 'IC_BLOODAB', label: 'Blood Abilities' },
] as const;
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number]['id'];
export interface OriginalInventoryItem {
  itemId: number;
  categorySymbol: InventoryCategory;
  nativeType: number;
  gameTypeSymbol?: string;
  name: { id: number; text: string | null; displayedText?: string | null };
  description: { id: number; text: string | null; displayedText?: string | null } | null;
  requestedIcons: [string, string];
  icons: [string, string];
  equipmentGroup: string | null;
  confidence: string;
}
export const INVENTORY_OPERATIONS = {
  use: 'Using or consuming items is not available in this version.',
  drop: 'Dropping items is unavailable in strategic Inventory.',
  give: 'Giving items is not available in this version.',
  equip: 'Equipment changes and hot-box assignment are not available in this version.',
  spells: 'Inventory only browses recovered entries. Preparation and casting are separate systems.',
} as const;

/** Resolve ownership again at the Inventory boundary, including direct/keyboard callers. */
export function inventoryModel(
  scenario: Scenario,
  state: StoredCampaign,
  viewerRealm: string,
  target: CharacterStatusTarget,
  overlays?: CharacterOverlays35,
) {
  const status = characterStatusModel(scenario, state, viewerRealm, target, overlays);
  if (!status?.own || !status.inventory.permitted) return null;
  const native = scenario.regents?.find((r) => r.id === status.id);
  if (!native) return null;
  const sheet = overlays?.characters ? character35(overlays.characters,status.id,state) : undefined;
  const blood = sheet && isBirthright15Campaign(state)
    ? bloodIds15(sheet.bloodline).map(id=>({id,...bloodDescription15(sheet.bloodline,id,
        status.masked ? undefined : sheet.editorValues?.heightened)})) : undefined;
  const ids = sheet
    ? [...sheet.inventory.itemIds]
    : native.inventory
        .map((id) => /^original-item-(\d+)$/.exec(id))
        .flatMap((match) => (match ? [Number(match[1])] : []));
  const runtime = isBirthright15Campaign(state) ? characterItems15(state,scenario,status.id) : [];
  const current = isBirthright15Campaign(state) && !!state.courtActions15?.state.strategicItems;
  const remaining=runtime.slice();
  const currentIds = ids.filter((id,index)=>{
    if(!current||!isPhysical15(id))return true;
    const pos=remaining.findIndex(i=>i.originalOwnerId===status.id&&i.sourceIndex===index&&i.originalItemId===id);
    if(pos<0)return false;
    remaining.splice(pos,1);return true;
  }).concat(current?remaining.map(i=>i.originalItemId):[]);
  const recipients = isBirthright15Campaign(state) && overlays ? (scenario.regents ?? []).filter((c) =>
    c.id !== status.id && strategicItemCharacter15(state,scenario,overlays,viewerRealm,c.id))
      .map((c) => ({id:c.id,name:c.name})) : [];
  return {
    status,
    blood,
    consumedItems: isBirthright15Campaign(state) ? state.courtActions15?.state.strategicItems?.instances.filter((i) => i.ownerId === status.id && i.consumed) ?? [] : [],
    learnedSpells: isBirthright15Campaign(state) ? state.courtActions15?.state.strategicItems?.learnedSpells.filter((x) => x.characterId === status.id) ?? [] : [],
    runtime, recipients, deceased: status.deceased,
    id: status.id,
    name: status.name,
    avatarId: status.avatarId,
    verified: sheet ? sheet.inventory.verified : native.inventoryVerified === true,
    itemIds: currentIds,
    masked: status.masked,
    magic: sheet && !status.masked ? characterMagicDetails(sheet) : null,
    currentState: current ? 'strategic-items-v1' as const : 'unimplemented' as const,
    worn: null,
    charges: null,
    hotBoxes: Array.from({ length: 6 }, (_, index) => ({ number: index + 1, assignment: personalItems15[runtime.find(i=>i.quick===index+1)?.originalItemId??0]?.name??null })),
  };
}
export type InventoryModel = NonNullable<ReturnType<typeof inventoryModel>>;

/** Preserve source order and IDs; duplicate physical entries are source-copy evidence, not charges. */
export function inventoryRows(
  model: InventoryModel,
  registry: readonly OriginalInventoryItem[],
  category: InventoryCategory,
) {
  const records = new Map(registry.map((item) => [item.itemId, item]));
  const rows = new Map<
    number,
    {
      item: OriginalInventoryItem;
      sourceCopies: number;
      worn: boolean | null;
      charges: number | null;
    }
  >();
  const powers = category==='IC_BLOODAB' ? model.blood : undefined;
  if (!model.verified && !model.runtime.length && !powers) return [];
  for (const id of powers?.map(p=>p.id) ?? model.itemIds) {
    const item = records.get(id);
    if (!item || item.categorySymbol !== category) continue;
    const row = rows.get(id);
    if (row) row.sourceCopies++;
    else {
      const runtime = model.runtime.find((i) => i.originalItemId === id);
      rows.set(id, { item, sourceCopies: 1, worn: runtime?.worn ?? null, charges: runtime?.charges ?? null });
    }
  }
  return [...rows.values()];
}
export function inventoryItemName(name: string, worn: boolean | null, charges: number | null) {
  return `${worn === true ? '* ' : ''}${name.trimEnd()}${charges !== null && charges >= 0 && charges < 255 ? ` (${charges})` : ''}`;
}
export function inventoryIcon(item: OriginalInventoryItem, selected: boolean) {
  return item.icons[selected ? 1 : 0] || 'UI/I_BLANK.PCX';
}
export function inventoryScroll(first: number, direction: -1 | 1, count: number) {
  return Math.max(0, Math.min(Math.max(0, count - 6), first + direction));
}
