import { rulingRegent } from './regents';
import { validateAdventureHealth15 } from './adventure-health15';
import { validateAdventureRun15 } from './adventure-run15';
import { validateCharacterEditorState } from './character-editor';
import { z } from 'zod';
import {
  saveSchema,
  legacySaveSchema,
  birthright15SaveCodec,
  type Campaign,
  type Birthright15Campaign,
  type StoredCampaign,
  type Scenario,
} from './schema';
import { type DomainOverlays, domainOverlaysSchema } from './domain-rules';
import { validateStateReferences } from './validation';
import { fortLevel } from './domains';
import { initializeDomainTurn } from './domain-turn';
import { usesPCDomainActions } from './domain-actions';
import { portIncomeRule } from './ports';
import { refreshLeyLines } from './ley-lines';
import { usesPCStrategy } from './military';
import { validateCharacterOverlays35, type CharacterOverlays35 } from './character-sheets';
import { validateRegencyState15 } from './regency15';
import { validateCourtActions15 } from './court-actions15';
import { freezeData, isImmutableData } from './immutable-data';
import { encodeCampaign15 } from './journal-sharing15';

// Bound both sides of the codec, including expansion of untrusted imports. The disk
// envelope is ASCII so its length is also its exact size in bytes on the desktop.
export const MAX_CAMPAIGN_BYTES = 256 * 1024 * 1024;
const MAX_PACKED_BYTES = 128 * 1024 * 1024;
function bounded(text: string) {
  if (text.length > MAX_CAMPAIGN_BYTES ||
    (text.length > MAX_CAMPAIGN_BYTES / 3 && new TextEncoder().encode(text).length > MAX_CAMPAIGN_BYTES))
    throw Error('Campaign exceeds the 256 MiB uncompressed save limit.');
  return text;
}

// SerializeCampaign emits this header in both versions. Scanning the header avoids a
// second JSON.parse of the world just to route it to the correct rules engine.
const header = /^\{"format":"birthright-hd","version":([12]),/;
const compressedHeader = '{"format":"regency-gzip",';
const envelope = z.strictObject({
  format: z.literal('regency-gzip'),
  version: z.union([z.literal(1), z.literal(2)]),
  bytes: z.number().int().positive().max(MAX_CAMPAIGN_BYTES),
  data: z.string().min(1),
});

/** Storage transport only. The inner document is the complete, validated save, including
 * both journals. Base64 keeps the file portable through the existing JSON text bridge. */
export async function packCampaign(text: string): Promise<string> {
  if (text.startsWith(compressedHeader)) {
    if (text.length > MAX_PACKED_BYTES) throw Error('Compressed save exceeds 128 MiB.');
    return text;
  }
  const version = Number(header.exec(bounded(text))?.[1]);
  if (!version) throw Error('Expected a serialized campaign.');
  const source = new Blob([text]);
  const compressed = source.stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
  if (bytes.length > MAX_PACKED_BYTES * 3 / 4) throw Error('Compressed save exceeds 128 MiB.');
  const chunks: string[] = [];
  // Divisible by three, so only the last chunk can contain padding.
  for (let i = 0; i < bytes.length; i += 24576)
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
  const packed = JSON.stringify({ format: 'regency-gzip', version, bytes: source.size, data: chunks.join('') });
  if (packed.length > MAX_PACKED_BYTES) throw Error('Compressed save exceeds 128 MiB.');
  return packed;
}

/** Read through the gzip trailer (CRC and length) before returning any payload.
 * The ordinary save decoder still verifies the schema, source fingerprints and replay. */
export async function unpackCampaign(text: string): Promise<string> {
  if (header.test(bounded(text))) return text;
  if (text.startsWith(compressedHeader) && text.length > MAX_PACKED_BYTES)
    throw Error('Compressed save exceeds 128 MiB.');
  const raw = JSON.parse(text);
  if (raw?.format !== 'regency-gzip') return text;
  const result = envelope.safeParse(raw);
  if (!result.success || text.length > MAX_PACKED_BYTES) throw Error('Invalid compressed campaign header.');
  const { bytes, version, data } = result.data;
  try {
    const binary = atob(data);
    const compressed = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) compressed[i] = binary.charCodeAt(i);
    const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const chunks: string[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bytes) {
        await reader.cancel();
        throw Error('Unexpected save expansion');
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    const decoded = chunks.join('');
    if (size !== bytes || Number(header.exec(decoded)?.[1]) !== version) throw Error('Invalid save metadata');
    return decoded;
  } catch {
    throw Error('The compressed campaign is damaged or incomplete.');
  }
}

export function serializeCampaign(campaign: StoredCampaign): string {
  if (isBirthright15(campaign)) {
    validateAdventureHealth15(campaign);
    validateAdventureRun15(campaign);
    validateRegencyState15(campaign);
    validateCourtActions15(campaign);
    const save = isImmutableData(campaign)
      ? { format: 'birthright-hd', version: 2, campaign: encodeCampaign15(campaign) }
      : z.encode(birthright15SaveCodec, { format: 'birthright-hd', version: 2, campaign });
    return bounded(JSON.stringify(save));
  }
  return bounded(JSON.stringify(legacySaveSchema.parse({ format: 'birthright-hd', version: 1, campaign })));
}
function isBirthright15(campaign: StoredCampaign): campaign is Birthright15Campaign {
  return campaign.domainRules?.id === 'birthright-1.5';
}
export function deserializeCampaign(text: string, scenario: Scenario): Campaign;
export function deserializeCampaign(
  text: string,
  scenario: Scenario,
  options: { domainRules: 'auto'; expectedOverlays: DomainOverlays; overlayContent: CharacterOverlays35; immutable?: boolean; legacyScenario?: Scenario },
): StoredCampaign;
export function deserializeCampaign(
  text: string,
  scenario: Scenario,
  options: {
    domainRules: 'birthright-1.5';
    expectedOverlays?: DomainOverlays;
    overlayContent?: CharacterOverlays35;
    /** Return the campaign deeply frozen. The same complete journal replay runs; with frozen
     * rules inputs its result then also serves the first command instead of being repeated. */
    immutable?: boolean;
  },
): Birthright15Campaign;
export function deserializeCampaign(
  text: string,
  scenario: Scenario,
  options?: {
    domainRules: 'birthright-1.5' | 'auto';
    legacyScenario?: Scenario;
    expectedOverlays?: DomainOverlays;
    overlayContent?: CharacterOverlays35;
    immutable?: boolean;
  },
): StoredCampaign {
  const raw = JSON.parse(bounded(text));
  // Report an incompatible world before interpreting its editor, overlay or journal data.
  if (raw?.format === 'birthright-hd' && raw.version === 2 &&
      raw.campaign?.scenarioId === scenario.id && scenario.fingerprint &&
      typeof raw.campaign.scenarioFingerprint === 'string' &&
      raw.campaign.scenarioFingerprint !== scenario.fingerprint)
    throw Error('Incompatible Birthright 1.5 campaign map or dataset. Start a new campaign or load this save in its original build. The save is unchanged.');
  if (raw?.campaign?.adventureRun15 && raw.campaign.adventureRun15.version !== 2)
    throw Error('This pre-release Adventure save uses a retired trial contract. Start a campaign without that trial; no automatic migration is supplied.');
  const save = saveSchema.parse(raw as unknown);
  if (save.version === 1 && options?.domainRules === 'auto' && options.legacyScenario)
    scenario = options.legacyScenario;
  validateCharacterEditorState(save.campaign,scenario,save.version === 2 ? options?.overlayContent : undefined);
  if (save.version === 2) {
    if (!options)
      throw new Error(
        'Birthright 1.5 foundation save: explicit 1.5 loading is required; gameplay is not active.',
      );
    if (options.expectedOverlays) {
      const expected = domainOverlaysSchema.parse(options.expectedOverlays);
      for (const key of ['characters', 'handlers'] as const) {
        const actual = save.campaign.domainRules.overlays[key];
        if (
          actual?.version !== expected[key]?.version ||
          actual?.fingerprint !== expected[key]?.fingerprint
        )
          throw new Error(`Birthright 1.5 ${key} overlay version/fingerprint mismatch`);
      }
    }
    validateScenarioIdentity(save.campaign, scenario);
    const attached = save.campaign.domainRules.overlays;
    if (attached.characters || attached.handlers || options.overlayContent)
      validateCharacterOverlays35(
        options.overlayContent ?? { characters: null, handlers: null },
        scenario,
        attached,
      );
    validateLoadedState(save.campaign, scenario);
    if (options.immutable) freezeData(save.campaign);
    validateRegencyState15(save.campaign, scenario, false, options.overlayContent);
    if (save.campaign.courtActions15 && !options.overlayContent)
      throw new Error('Court/action saves require their exact overlay content');
    validateCourtActions15(save.campaign, scenario, options.overlayContent);
    validateAdventureHealth15(save.campaign);
    validateAdventureRun15(save.campaign);
    return save.campaign;
  }
  if (options?.domainRules === 'birthright-1.5')
    throw new Error('Legacy saves are not automatically converted to Birthright 1.5.');
  const state = save.campaign;
  // Legacy saves are already inside their current action turn; never backfill a season.
  if (usesPCDomainActions(scenario))
    state.seasonFlow ??= { phase: 'actions', transitionId: `legacy-${state.turn}` };
  state.settlementVersion ??= 1;
  // Old saves already completed their current post-report phase. Never backfill past events.
  if (raw.campaign.eventHistory === undefined) state.lastCampaignEventTurn = state.turn;
  if (usesPCStrategy(scenario)) {
    for (const d of scenario.realms.filter((r) => r.specialBehavior === 'monsters')) {
      const realm = state.realms.find((r) => r.id === d.id);
      if (realm) {
        realm.behavior = 'monsters';
        realm.controller = 'ai';
        if (state.domainTurn && !realm.eliminated && !state.domainTurn.order.includes(realm.id))
          state.domainTurn.order.push(realm.id);
      }
    }
    // Recover per-record icon identity without replacing armies, IDs, strength or balances.
    const originals = scenario.initial.armies.flatMap((a) => a.units);
    for (const a of state.armies)
      for (const u of a.units) {
        const original = originals.find((t) => t.sourceId === u.sourceId && t.id === u.id);
        if (original?.nativeIcon !== undefined && u.type.startsWith('original-troop-')) {
          u.type = original.type;
          u.nativeIcon = original.nativeIcon;
          u.nativeTypeCode = original.nativeTypeCode;
        }
      }
  }
  if (usesPCDomainActions(scenario)) {
    state.roads ??= [];
    state.tributes ??= [];
    state.ports ??= structuredClone(scenario.initial.ports ?? []);
    state.leyLines ??= structuredClone(scenario.initial.leyLines ?? []).filter(
      (l) =>
        state.holdings.some((h) => h.id === l.fromHoldingId) &&
        state.holdings.some((h) => h.id === l.toHoldingId),
    );
    refreshLeyLines(state);
    for (const p of state.ports) p.incomeRule = portIncomeRule(p.kind);
    for (const r of state.realms) {
      r.court ??= scenario.initial.domains?.find((d) => d.id === r.id)?.court ?? 1;
      r.bloodlineStrength ??= rulingRegent(scenario, r.id, state)!.bloodline.strength;
      r.knownSpells ??= [...(rulingRegent(scenario, r.id, state)!.realmSpells ?? [])];
    }
  }
  validateScenarioIdentity(state, scenario);
  // Additive v1 extension. Old saves had reciprocal wars and no occupation timing.
  // Preserve all entities/resources; require a newly observed boundary for investiture.
  if (!state.warDeclarations) {
    state.warDeclarations = state.treaties
      .filter((t) => t.kind === 'war')
      .flatMap((t) => [
        { actor: t.a, target: t.b, turn: t.since },
        { actor: t.b, target: t.a, turn: t.since },
      ]);
    for (const p of state.provinces)
      if (p.occupiedBy) {
        p.occupationSinceTurn = state.turn;
        delete p.investitureReadyTurn;
      }
    // Earlier occupation saves aggregated the occupier's castles in p.fort.
    // Preserve every fort and its saved owner; only rebuild this derived summary.
    if (state.fortifications) for (const p of state.provinces) p.fort = fortLevel(state, p);
    state.log.push({
      code: 'save.warfare-upgraded',
      turn: state.turn,
      realmId: state.playerRealm,
      data: {},
    });
  }
  if (usesPCDomainActions(scenario) && state.seasonFlow?.phase === 'actions' && !state.domainTurn) {
    const remaining = state.realms.find((r) => r.id === state.playerRealm)!.actions;
    initializeDomainTurn(state, true, Math.min(3, 4 - remaining));
    state.log.push({
      code: 'save.domain-rounds-upgraded',
      turn: state.turn,
      realmId: state.playerRealm,
      data: { remaining },
    });
  }
  validateLoadedState(state, scenario);
  return state;
}

function validateScenarioIdentity(state: StoredCampaign, scenario: Scenario) {
  if (state.scenarioId !== scenario.id || state.scenarioRevision !== scenario.revision)
    throw new Error('This save requires a different scenario version');
  if (state.scenarioFingerprint !== scenario.fingerprint)
    throw new Error('Load the same private Anuire dataset and adapter version used by this save.');
}

function validateLoadedState(state: StoredCampaign, scenario: Scenario) {
  validateStateReferences(state, scenario);
  const ids = [
    ...state.armies.map((a) => a.id),
    ...state.armies.flatMap((a) => a.units.map((u) => u.id)),
    ...(state.fortifications?.map((f) => f.id) ?? []),
    ...state.holdings.map((h) => h.id),
    ...state.tradeRoutes.map((t) => t.id),
    ...(state.tributes ?? []).map((t) => t.id),
    ...(state.leyLines ?? []).map((l) => l.id),
    ...(state.characters ?? []).map((c) => c.id),
    ...state.effects.flatMap((e) => (e.id ? [e.id] : [])),
  ];
  if (
    ids.some(
      (id) =>
        /^(army|unit|fort|holding|route|tribute|ley|effect|character)-\d+$/.test(id) &&
        Number(id.split('-')[1]) >= state.nextId,
    )
  )
    throw new Error('Invalid ID sequence');
}
