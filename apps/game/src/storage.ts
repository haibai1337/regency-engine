import {
  deserializeCampaign,
  packCampaign,
  serializeCampaign,
  unpackCampaign,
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
      storage: Pick<Storage, 'getItem' | 'setItem'> & {
        readCampaign(key: string, previous: boolean): Promise<string | null>;
        writeCampaign(key: string, value: string): Promise<void>;
      };
      updates?: import('./DesktopUpdates').UpdateBridge;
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
  adventures?: boolean;
  tacticalBattles?: boolean;
  percentageOdds?: boolean;
  showAllUnits?: boolean;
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
  adventures: true,
  tacticalBattles: true,
  percentageOdds: false,
  showAllUnits: false,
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
    adventures: v.adventures !== false,
    tacticalBattles: v.tacticalBattles !== false,
    percentageOdds: v.percentageOdds === true,
    showAllUnits: v.showAllUnits === true,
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
const database = 'birthright-hd.campaigns';
const storeName = 'slots';
// Remember only numeric revisions, never the history or the campaign payload.
const inspected = new Map<string, number>();
const recovered = new Map<string, number>();

function openSlots() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

// Each slot has a numeric head and two alternating blobs. Changing both keys in
// one strict transaction preserves the last checkpoint without rewriting it.
// A retry after recovery replaces the bad generation only if another tab has
// not already advanced the head. No synchronous Web Storage mirror is written.
async function browserSlot(key: string, previous: boolean, value?: string) {
  const db = await openSlots();
  try {
    const { data, head } = await new Promise<{ data?: Blob; head: number }>((resolve, reject) => {
      const tx = value === undefined
        ? db.transaction(storeName)
        : db.transaction(storeName, 'readwrite', { durability: 'strict' });
      const store = tx.objectStore(storeName);
      let head = 0, data: Blob | undefined, failure: unknown;
      tx.oncomplete = () => resolve({ data, head });
      tx.onabort = () => reject(failure ?? tx.error ?? Error('Campaign transaction was interrupted.'));
      const pointer = store.get(key);
      pointer.onsuccess = () => {
        try {
          head = pointer.result ?? 0;
          if (!Number.isSafeInteger(head) || head < 0 || head > Number.MAX_SAFE_INTEGER - 2)
            throw Error('Invalid campaign slot.');
          if (value !== undefined) {
            const next = head + (recovered.get(key) === head ? 2 : 1);
            store.put(new Blob([value], { type: 'application/json' }), [key, next % 2]);
            store.put(next, key);
          } else if (head) {
            const request = store.get([key, (head + Number(previous)) % 2]);
            request.onsuccess = () => { data = request.result; };
          }
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
    if (value !== undefined) {
      recovered.delete(key);
      return null;
    }
    if (!previous) inspected.set(key, head);
    // Existing local saves are read only when this slot has no IndexedDB history.
    if (!head && !previous) return localStorage.getItem(key);
    if (!data && previous) return null;
    if (!(data instanceof Blob)) throw Error('The saved campaign is damaged or incomplete.');
    const text = await data.text();
    if (previous && inspected.get(key) === head) recovered.set(key, head);
    return text;
  } finally { db.close(); }
}

export const browserCampaigns = {
  readCampaign: (key: string, previous: boolean) => browserSlot(key, previous),
  writeCampaign: async (key: string, value: string) => { await browserSlot(key, false, value); },
};

function campaignStore() {
  return import.meta.env.MODE === 'engine' && window.regency ? window.regency.storage : browserCampaigns;
}

// Capture the submission order before any asynchronous packing or storage.
// The caller observes its own failure. A failed operation does not poison retries.
let pending = Promise.resolve();
export function pendingCampaignWrites() {
  return pending;
}
export function saveCampaign(
  state: StoredCampaign,
  automatic = false,
  validatedText?: string | (() => Promise<string>),
) {
  const key = slot(state.scenarioId, state.scenarioFingerprint, automatic);
  const operation = pending.then(async () => {
    const text = typeof validatedText === 'function'
      ? await validatedText()
      : await packCampaign(validatedText ?? serializeCampaign(state));
    if (adventureTest) {
      sessionStorage.setItem(key, await unpackCampaign(text));
      if (!automatic) sessionStorage.setItem('birthright-hd.test-path', location.pathname+location.search);
      return;
    }
    try {
      await campaignStore().writeCampaign(key, text);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'QuotaExceededError')
        throw Error('Browser campaign storage is full. Free space or export the campaign file.', { cause: error });
      throw error;
    }
  });
  pending = operation.catch(() => {});
  return operation;
}
function slot(id: string, fingerprint: string | undefined, automatic: boolean) {
  return fingerprint
    ? `birthright-hd.${automatic ? 'auto' : 'save'}.${id}.${fingerprint}`
    : automatic
      ? AUTO_KEY
      : SAVE_KEY;
}
export class EmptyCampaignSlot extends Error {}
export async function readCampaign(scenario: Scenario, automatic = false, previous = false) {
  await pendingCampaignWrites();
  const key = slot(scenario.id, scenario.fingerprint, automatic);
  const raw = adventureTest
    ? (previous ? null : sessionStorage.getItem(key))
    : await campaignStore().readCampaign(key, previous);
  if (!raw) throw new EmptyCampaignSlot(scenario.regions.some(r => r.id === 'kiergard-brechtur')
    ? 'No saved campaign in this slot. Earlier beta saves are incompatible with the Kiergard map and remain in their original slots.'
    : 'No saved campaign in this slot.');
  return raw;
}
export async function loadCampaign(scenario: Scenario, automatic = false) {
  return deserializeCampaign(await unpackCampaign(await readCampaign(scenario, automatic)), scenario);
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
