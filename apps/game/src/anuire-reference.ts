import type { CharacterOverlays35 } from '../../../packages/core';
import { loadAnuireScenario, buildAnuireCharacterOverlays35, standardCampaign15 } from '../../../packages/world-data';

/** Shared imported data for campaign startup and isolated reference reviews. */
export async function loadAnuireReference(world: 'standard' | 'reference' = 'reference') {
  const anuire = await fetch('/original/anuire.research.json');
  if (!anuire.ok) throw Error(import.meta.env.MODE === 'engine' ? 'Anuire campaign data is missing.' : 'Anuire campaign data is missing. Run npm run assets:import.');
  const data = await anuire.json();
  const response = await fetch('/original/economy.research.json');
  const magic = await fetch('/original/magic.research.json');
  const strategy = await fetch('/original/strategy.research.json');
  const installed = import.meta.env.MODE === 'engine';
  if (installed && (!response.ok || !magic.ok || !strategy.ok))
    throw Error('The local Anuire installation is incomplete.');
  const magicData = magic.ok ? await magic.json() : undefined;
  const legacyScenario = await loadAnuireScenario(
    data,
    response.ok ? await response.json() : undefined,
    magicData,
    strategy.ok ? await strategy.json() : undefined,
  );
  const scenario = world === 'standard' && magicData && strategy.ok && response.ok
    ? await standardCampaign15(legacyScenario) : legacyScenario;
  if (installed && scenario.originalStrategicAI?.evidence !== 'original-cd')
    throw Error('The BIRTHV10 AI tables are missing.');
  let overlays: CharacterOverlays35 | null = null;
  let overlayError = 'Original magic inventory data is required for Birthright 1.5.';
  if (magicData) {
    try {
      overlays = buildAnuireCharacterOverlays35(scenario, data, magicData);
    } catch (error) {
      overlayError = error instanceof Error ? error.message : String(error);
    }
  }
  if (installed && !overlays) throw Error(overlayError);
  return { scenario, legacyScenario, overlays, overlayError: overlays ? '' : overlayError };
}
