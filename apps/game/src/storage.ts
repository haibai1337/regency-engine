import {
  deserializeCampaign,
  serializeCampaign,
  type StoredCampaign,
  type Scenario,
} from '../../../packages/core';
export const SAVE_KEY = 'birthright-hd.save.v1',
  AUTO_KEY = 'birthright-hd.auto.v1';
const SOUNDTRACK_VERSION = 1;
// All campaign writes, including the mandatory visit checkpoints, use the same
// storage boundary. A review tab must never fall back to the player's slot.
export const adventureTest = import.meta.env.DEV && typeof location !== 'undefined' &&
  location.pathname.startsWith('/adventures/');
declare global {
  interface Window {
    regency?: {
      storage: Pick<Storage, 'getItem' | 'setItem'>;
      repair(): void;
      fullscreen(): void;
      exit(): void;
    };
  }
}
const storage = () => adventureTest ? sessionStorage :
  (import.meta.env.MODE === 'engine' && window.regency ? window.regency.storage : localStorage);
export interface Settings {
  labels: boolean;
  percentageOdds?: boolean;
  fullHD?: boolean;
  autosave: boolean;
  largeText: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  effectsVolume: number;
  muted: boolean;
  campaignTrack: string;
}
export const defaultSettings: Settings = {
  labels: true,
  percentageOdds: false,
  fullHD: false,
  autosave: true,
  largeText: false,
  musicEnabled: true,
  musicVolume: 0.45,
  effectsVolume: 0.6,
  muted: false,
  campaignTrack: 'default',
};
export function loadSettings(): Settings {
  const raw = storage().getItem('birthright-hd.settings');
  if (!raw) return adventureTest ? { ...defaultSettings, muted: true, autosave: false } : defaultSettings;
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== 'object' || !parsed) throw new Error('Invalid settings');
  const v = parsed as Record<string, unknown>;
  if (
    typeof v.labels !== 'boolean' ||
    typeof v.autosave !== 'boolean' ||
    typeof v.largeText !== 'boolean'
  )
    throw new Error('Invalid settings');
  const volume = (name: string, fallback: number) => {
    const value = v[name];
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.min(1, value))
      : fallback;
  };
  return {
    labels: v.labels,
    percentageOdds: v.percentageOdds === true,
    fullHD: v.fullHD === true,
    autosave: v.autosave,
    largeText: v.largeText,
    musicEnabled: typeof v.musicEnabled === 'boolean' ? v.musicEnabled : true,
    musicVolume: volume('musicVolume', 0.45),
    effectsVolume: volume('effectsVolume', 0.6),
    muted: typeof v.muted === 'boolean' ? v.muted : false,
    campaignTrack:
      v.soundtrackVersion === SOUNDTRACK_VERSION &&
      typeof v.campaignTrack === 'string' &&
      /^(?:default|MUSIC\/\d+\.WAV)$/.test(v.campaignTrack)
        ? v.campaignTrack
        : 'default',
  };
}
export function persistSettings(settings: Settings) {
  // Older selections predate recovery of the real realm cue and must not silently
  // override it. Later explicit manual selections are retained with this version.
  storage().setItem(
    'birthright-hd.settings',
    JSON.stringify({ ...settings, soundtrackVersion: SOUNDTRACK_VERSION }),
  );
}
export function saveCampaign(state: StoredCampaign, automatic = false, validatedText?: string) {
  storage().setItem(
    slot(state.scenarioId, state.scenarioFingerprint, automatic),
    validatedText ?? serializeCampaign(state),
  );
  if (adventureTest && !automatic) sessionStorage.setItem('birthright-hd.test-path', location.pathname);
}
function slot(id: string, fingerprint: string | undefined, automatic: boolean) {
  return fingerprint
    ? `birthright-hd.${automatic ? 'auto' : 'save'}.${id}.${fingerprint}`
    : automatic
      ? AUTO_KEY
      : SAVE_KEY;
}
export function readCampaign(scenario: Scenario, automatic = false) {
  const raw = storage().getItem(slot(scenario.id, scenario.fingerprint, automatic));
  if (!raw) throw new Error('No saved campaign in this slot.');
  return raw;
}
export function loadCampaign(scenario: Scenario, automatic = false) {
  return deserializeCampaign(readCampaign(scenario, automatic), scenario);
}
export function downloadCampaign(state: StoredCampaign, validatedText?: string) {
  const blob = new Blob([validatedText ?? serializeCampaign(state)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `birthright-turn-${state.turn}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
