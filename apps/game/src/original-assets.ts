import { validateDiscoveryProof } from '../../../packages/core/adventure-discovery';
import { validateAdventureAdmission, type AdventureAdmissionCatalog } from '../../../packages/core/adventure-admission';
export interface OriginalAsset {
  file: string;
  width?: number;
  height?: number;
  frames?: string[];
  frameMs?: number;
}
export interface OriginalAssets {
  version: 1;
  assets: Record<string, OriginalAsset>;
  portraits: Record<string, string>;
  mapIcons: string[];
  troopIcons?: Record<number, string>;
  eventReports?: Record<string, string>;
  music: {
    menu: string;
    campaign: string;
    campaignFallback: boolean;
    note: string;
    battle?: string;
    credits?: string;
    victory?: string[];
    defeat?: string[];
    combatDefeat?: string;
    finale?: string;
    adventures?: Record<string, string>;
  };
  effects: { click: string; order: string; error: string; council?: string; magic?: string };
}
let pending: Promise<OriginalAssets> | undefined;
let adventureMetadata: Promise<{ catalog: AdventureAdmissionCatalog; proof: ReturnType<typeof validateDiscoveryProof> }> | undefined;
/** Qualified metadata from the existing manifest, shared by catalogue and opt-in admission. */
export function loadAdventureMetadata() {
  adventureMetadata ??= fetch('/original/adventure/manifest.json').then(async response => {
    if (!response.ok) throw Error('Original Adventure catalogue is unavailable.');
    const data = await response.json();
    return { catalog: validateAdventureAdmission(data.admission), proof: validateDiscoveryProof(data.discovery) };
  }).catch(error => { adventureMetadata = undefined; throw error; });
  return adventureMetadata;
}
export async function loadAdventureAdmission() { return (await loadAdventureMetadata()).catalog; }
export function assetFileUrl(file?: string) {
  return file && /^(?:images|audio|text)\/[A-Za-z0-9_./&!+ -]+$/.test(file) && !file.includes('..')
    ? '/original/' + file
    : undefined;
}
export function assetUrl(pack: OriginalAssets | null, id: string) {
  return assetFileUrl(pack?.assets[id]?.file);
}
export function loadOriginalAssets() {
  pending ??= fetch('/original/runtime.json')
    .then(async (r) => {
      if (!r.ok)
        throw new Error(import.meta.env.MODE === 'engine' ? 'Original graphics and soundtrack are missing.' : 'Original graphics and soundtrack are missing. Run npm run assets:import.');
      const data = (await r.json()) as OriginalAssets;
      if (data.version !== 1 || !data.assets || !data.music || !data.portraits || !data.mapIcons)
        throw new Error(import.meta.env.MODE === 'engine' ? 'Invalid original asset manifest.' : 'Invalid original asset manifest. Run npm run assets:import.');
      for (const id of [
        'MAP/LGMAP.PCX',
        'UI/MAINPANL.PCX',
        'UI/DTURN_BK.PCX',
        data.music.menu,
        data.music.campaign,
        data.effects?.click,
      ])
        if (!id || !assetUrl(data, id))
          throw new Error('Required original asset is missing: ' + (id ?? 'audio definitions'));
      return data;
    })
    .catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
  return pending;
}
