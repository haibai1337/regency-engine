import { decodeStatusFont, loadStatusArt, type StatusArt } from './character-status-art';
import type { OriginalInventoryItem } from './inventory-data';
import type { OriginalSpellMapping } from './spellbook-data';

export interface InventoryArt {
  art: StatusArt;
  items: OriginalInventoryItem[];
  spells: OriginalSpellMapping[];
}
let pending: Promise<InventoryArt> | undefined;
export function loadInventoryArt() {
  pending ??= Promise.all([
    loadStatusArt(),
    fetch('/original/inventory/manifest.json').then(async (response) => {
      if (!response.ok) throw Error('Recovered Inventory assets are unavailable.');
      const manifest = (await response.json()) as {
        version: number;
        registry: { file: string };
        fonts: { selector: number; file: string }[];
      };
      if (manifest.version !== 1 || manifest.registry?.file !== 'items.json')
        throw Error('Invalid Inventory manifest.');
      const [items, spells, fonts] = await Promise.all([
        fetch('/original/inventory/items.json').then(async (r) => {
          if (!r.ok) throw Error('Item mappings unavailable.');
          return (await r.json()) as OriginalInventoryItem[];
        }),
        fetch('/original/inventory/spells.json').then(async (r) => {
          if (!r.ok) throw Error('Spell context mappings unavailable.');
          return (await r.json()) as OriginalSpellMapping[];
        }),
        Promise.all(
          manifest.fonts.map(async (font) => {
            if (!/^fonts\/[A-Z0-9_.]+\.bin$/.test(font.file))
              throw Error('Invalid Inventory font path.');
            const response = await fetch('/original/inventory/' + font.file);
            if (!response.ok) throw Error('Inventory font unavailable.');
            return [
              font.selector,
              decodeStatusFont(new Uint8Array(await response.arrayBuffer())),
            ] as const;
          }),
        ),
      ]);
      if (items.length !== 264 || new Set(items.map((i) => i.itemId)).size !== 264)
        throw Error('Invalid recovered item registry.');
      if (
        spells.length !== 59 ||
        new Set(spells.map((s) => s.itemId)).size !== 59 ||
        spells.some(
          (s) => !items.some((i) => i.itemId === s.itemId && i.categorySymbol === 'IC_SPELL'),
        )
      )
        throw Error('Invalid recovered spell context registry.');
      return { items, spells, fonts };
    }),
  ])
    .then(([shared, loaded]) => ({
      art: { ...shared, fonts: new Map([...shared.fonts, ...loaded.fonts]) },
      items: loaded.items,
      spells: loaded.spells,
    }))
    .catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
  return pending;
}
