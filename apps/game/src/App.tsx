import { byVersion } from '../../../packages/core/adventure-expeditions';
import { PercentageOdds } from './action-chance';
import { SeawardLetter, seawardReturn } from './SeawardLetters';
import { AdventureSites15, lastExpedition15 } from './AdventureSites15';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { adventureParticipant, adventureReferenceParticipant, validateAdventureParticipant, type AdventureParticipant } from '../../../packages/core/adventure-participant';
import { adventureHealthBlockReason15 } from '../../../packages/core/adventure-health15';
import type { AdventureRunCommand15 } from '../../../packages/core/adventure-campaign-state15';
import type { AdventureHealthCommand15 } from '../../../packages/core/adventure-health-state15';
import {
  applyCommand,
  canAdvanceOther15,
  createCampaign,
  enableRecentLegacyHistory,
  MAX_CAMPAIGN_BYTES,
  type StoredCampaign,
  type Campaign,
  type CharacterOverlays35,
  type PlayerCommand15,
  type CharacterEditCommand,
  isBirthright15Campaign,
  type Command,
  type RulesetId,
  type Scenario,
  realmSelectable,
  domainFocus,
  commandRealm,
  playerCommandRealm15,
  playerAuthorization15,
  playerControls,
  DEFAULT_CAMPAIGN_EVENTS,
  type CampaignEventOptions,
  type CampaignDifficulty,
  type SelectionMode,
} from '../../../packages/core';
import { loadAnuireScenario } from '../../../packages/world-data';
import { loadAnuireReference } from './anuire-reference';
import { PlayerClient15 } from './player-client15';
import { AutoplayControls } from './AutoplayControls';
import { DMToolkit } from './DMToolkit';
import { AutoplaySession, AUTOPLAY_DELAY, type AutoplayStatus, type AutoplaySpeed } from './autoplay-session';
import { autosaveDue } from './autosave-policy';
import type { PlayerWork15 } from './player-worker15';
import { SierraCampaign15 as Birthright15CampaignView } from './SierraCampaign15';
import { type MapOverlay } from '../../../packages/rendering/types';
import { Icon } from '../../../packages/ui/Icon';
import { errors, logText, season } from '../../../packages/ui/strings';
import { type Panel } from './Sidebar';
import { Modal } from './Modal';
import { CharacterEditor } from './CharacterEditor';
import { loadAdventureMetadata, loadOriginalAssets, assetUrl, type OriginalAssets } from './original-assets';
import { originalAudio } from './audio';
import { OptionsPanel } from './OptionsPanel';
import { UpdateNotice, useDesktopUpdates } from './DesktopUpdates';
import { GorgonScene } from './GorgonScene';
import { NewGamePanel } from './NewGamePanel';
import { courtForFaction, prepareCourt } from './council-art';
import { HDControls15, strategicMaterials } from './StrategicArt';
import { ClassicCampaign, ClassicMainMenu } from './ClassicChrome';
import './classic.css';
import './strategy-hd.css';
function UnavailableAdventure({ onClose, visit }: Parameters<typeof import('./AdventureReview').default>[0]) {
  return <main className="setup-screen"><p role="alert">The Adventure viewer could not load. {visit ? 'Your saved visit remains available.' : 'No HP has been applied.'}</p><button onClick={onClose}>{visit ? 'Close viewer' : 'Return without applying HP'}</button></main>;
}
const AdventureReview = lazy(() => import('./AdventureReview').catch(() => ({ default: UnavailableAdventure })));
import {
  defaultSettings,
  downloadCampaign,
  readCampaign,
  EmptyCampaignSlot,
  loadSettings,
  persistSettings,
  pendingCampaignWrites,
  saveCampaign,
  type Settings,
} from './storage';
type Dialog = 'new' | 'load' | 'settings' | 'help' | 'menu' | 'editor' | null;
async function adventureData() {
  const { catalog, proof } = await loadAdventureMetadata();
  return { catalog: JSON.parse(JSON.stringify(catalog)), proof: JSON.parse(JSON.stringify(proof)) };
}
async function battleCards() {
  const { loadBattlefieldCards } = await import('../../../packages/rendering/battlefield-art');
  return loadBattlefieldCards(new AbortController().signal);
}
type AdventureStart = { soloCourt?:boolean; party?:boolean; name: string; load: (scenario: Scenario) => Promise<string> };
export function App({ adventure = false, onCloseAdventure, adventureStart }: {
  adventureStart?: AdventureStart;
  adventure?: boolean;
  onCloseAdventure?: () => void;
} = {}) {
  const [original, setOriginal] = useState<OriginalAssets | null>(null);
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [legacyScenario, setLegacyScenario] = useState<Scenario | null>(null);
  const [overlays15, setOverlays15] = useState<CharacterOverlays35 | null>(null);
  const [overlayError15, setOverlayError15] = useState('');
  const [assetError, setAssetError] = useState('');
  const [campaignError, setCampaignError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setAssetError('');
    setCampaignError('');
    void loadOriginalAssets()
      .then((pack) => {
        if (active) setOriginal(pack);
      })
      .catch((error) => {
        if (active) setAssetError(String(error.message ?? error));
      });
    // Isolated adventure rehearsals use their own fixed reference world.
    void loadAnuireReference(adventureStart || adventure ? 'reference' : 'standard')
      .then((data) => {
        if (active) {
          setScenario(data.scenario);
          setLegacyScenario(data.legacyScenario);
          setOverlays15(data.overlays);
          setOverlayError15(data.overlayError);
        }
      })
      .catch((error) => {
        if (active) setCampaignError(String(error.message ?? error));
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  if (original && scenario) {
    if (adventure && onCloseAdventure)
      return <ReferenceAdventure scenario={scenario} overlays={overlays15} onClose={onCloseAdventure} />;
    return (
      <Game
        adventureStart={adventureStart}
        legacyScenario={legacyScenario ?? scenario}
        original={original}
        scenario={scenario}
        overlays15={overlays15}
        overlayError15={overlayError15}
      />
    );
  }
  return (
    <main className="setup-screen" aria-label={adventure ? 'Opening Adventure' : 'Birthright setup'}>
      <h1>Birthright HD</h1>
      <h2>{adventure ? 'Ruidewash Keep' : 'Anuire campaign setup'}</h2>
      <p>
        {assetError || campaignError
          ? 'Original game data is required before starting a campaign.'
          : adventure ? 'Opening the first guard encounter…' : 'Loading Anuire and original game assets…'}
      </p>
      {assetError && <p role="alert">{assetError}</p>}
      {campaignError && <p role="alert">{campaignError}</p>}
      {(assetError || campaignError) && (import.meta.env.MODE === 'engine' ? (
        window.regency ? <button onClick={() => window.regency?.repair()}>Repair game files</button> :
          <p>Check your local Birthright installation, then restart the game.</p>
      ) : (
        <>
          <p>
            Place your disc at <code>reference/original/RPGBGA.BIN</code>, then run:
          </p>
          <pre>npm run assets:import</pre>
          <button onClick={() => setAttempt((n) => n + 1)}>Retry setup</button>
        </>
      ))}
      {import.meta.env.MODE !== 'engine' && campaignError && (
        <label className="setup-import">
          Load extracted Anuire campaign data
          <input
            type="file"
            accept=".json,application/json"
            data-testid="anuire-campaign-import"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              if (file.size > 32_000_000) {
                setCampaignError('Campaign data exceeds the 32 MB limit.');
                return;
              }
              void file
                .text()
                .then((text) => loadAnuireScenario(JSON.parse(text)))
                .then((data) => {
                  setScenario(data);
                  setCampaignError('');
                })
                .catch((error) =>
                  setCampaignError('Anuire load failed: ' + String(error.message ?? error)),
                );
            }}
          />
        </label>
      )}
    </main>
  );
}
function ReferenceAdventure({ scenario, overlays, onClose }: {
  scenario: Scenario;
  overlays: CharacterOverlays35 | null;
  onClose: () => void;
}) {
  const [input] = useState(() => {
    try {
      if (!overlays) throw Error('Original character data is unavailable.');
      return { participant: adventureReferenceParticipant(scenario, overlays) };
    } catch (e) {
      return { error: String(e) };
    }
  });
  if (!AdventureReview || !input.participant)
    return <main className="setup-screen"><p role="alert">{input.error}</p><button onClick={onClose}>Return</button></main>;
  return <Suspense fallback={<p>Opening first guard encounter…</p>}>
    <AdventureReview participant={input.participant} onClose={onClose} />
  </Suspense>;
}
function Game({
  adventureStart,
  original,
  scenario: standard,
  legacyScenario,
  overlays15,
  overlayError15,
}: {
  adventureStart?: AdventureStart;
  original: OriginalAssets;
  scenario: Scenario;
  legacyScenario: Scenario;
  overlays15: CharacterOverlays35 | null;
  overlayError15: string;
}) {
  const [state, setState] = useState<StoredCampaign | null>(null);
  const [seaPost, setSeaPost] = useState<ReturnType<typeof seawardReturn>>();
  const [visitOpen, setVisitOpen] = useState(false);
  const visitClose = useRef<(() => Promise<void>) | undefined>(undefined);
  const [adventureSnapshot, setAdventureSnapshot] = useState<AdventureParticipant>();
  const [adventureHealthReason, setAdventureHealthReason] = useState<string>();
  const [domain15, setDomain15] = useState(!!overlays15);
  const setupScenario = domain15 ? standard : legacyScenario;
  const scenario = state ? isBirthright15Campaign(state) ? standard : legacyScenario : setupScenario;
  const [management15, setManagement15] = useState<'basic' | 'advanced' | 'expert'>('basic');
  const [busy15, setBusy15] = useState(false);
  const [endingSeason, setEndingSeason] = useState(false);
  const working15 = useRef(false);
  const autoplaySession = useRef(new AutoplaySession());
  const [autoplay, setAutoplay] = useState<AutoplayStatus>('off');
  const [autoplaySpeed, setAutoplaySpeed] = useState<AutoplaySpeed>('observe');
  const [haltOther15, setHaltOther15] = useState(false);
  const [toolkitOpen, setToolkitOpen] = useState(false);
  const [resumeLegacy, setResumeLegacy] = useState(false);
  const [campaignSession, setCampaignSession] = useState(0);
  const client15 = useRef<PlayerClient15 | null>(null);
  const saving = useRef(0);
  const [autosaveError, setAutosaveError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [loadRules, setLoadRules] = useState('auto');
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!saving.current && !endingSeason) return;
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [endingSeason]);
  useEffect(() => {
    const client = new PlayerClient15(standard, overlays15, legacyScenario);
    client15.current = client;
    void client.ready.catch((e) => {
      if (client15.current === client) notice(String(e.message), true);
    });
    return () => {
      client15.current = null;
      client.destroy();
    };
  }, [standard, overlays15, legacyScenario]);
  const active15 = !!state && isBirthright15Campaign(state);
  const hdControls = state ? active15 : domain15;
  useEffect(() => {
    if (active15) return;
    void client15.current?.releaseAfter(pendingCampaignWrites()).catch(e => notice(String(e.message), true));
  }, [active15]);
  const [councilOpen, setCouncilOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const updates = useDesktopUpdates(!state && !adventureStart);
  useEffect(() => {
    if (dialog === 'load') setLoadRules(state ? (scenario === legacyScenario ? 'legacy' : '1.5') : 'auto');
  }, [dialog, scenario, legacyScenario, !!state]);
  const [selected, setSelected] = useState(scenario.provinces[0]!.id);
  const [panel, setPanel] = useState<Panel>('province');
  const [overlay, setOverlay] = useState<MapOverlay>('political');
  const [settings, setSettings] = useState<Settings>(defaultSettings);
  const gameSurface = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const surface = gameSurface.current;
    if (!settings.fullHD || !surface) return;
    const fit = () => {
      const ratio = Math.min(window.innerWidth / surface.offsetWidth, window.innerHeight / surface.offsetHeight);
      surface.style.setProperty('--game-scale', String(ratio));
    };
    fit();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
      surface.style.removeProperty('--game-scale');
    };
  }, [settings.fullHD]);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [realmId, setRealmId] = useState(
    scenario.realms.find((r) => realmSelectable(scenario, r.id))!.id,
  );
  const [regentId, setRegentId] = useState(
    standard.realms.find((r) => r.id === realmId)!.regent.id,
  );
  function chooseRealm(id: string) {
    if (id === realmId) return;
    setRealmId(id);
    setRegentId(setupScenario.realms.find((r) => r.id === id)!.regent.id);
  }
  const [seed, setSeed] = useState('1997');
  const [victoryTarget, setVictoryTarget] = useState<300 | 400 | 500>(400);
  const [ruleset, setRuleset] = useState<RulesetId>('ENHANCED');
  const [eventDefaults, setEventDefaults] = useState<CampaignEventOptions>({
    ...DEFAULT_CAMPAIGN_EVENTS,
  });
  const [difficulty, setDifficulty] = useState<CampaignDifficulty>('medium');
  const [selectionDefaults, setSelectionDefaults] = useState<SelectionMode>(
    scenario.selection?.mode ?? 'CLASSIC',
  );
  const [diplomacyDefaults, setDiplomacyDefaults] = useState(false);
  const [allowProvinceBids, setAllowProvinceBids] = useState(false);
  const [incorporationDefault, setIncorporationDefault] = useState(false);
  const [gorgonAnuireDiplomacy, setGorgonAnuireDiplomacy] = useState(false);
  const [expireIdleWars, setExpireIdleWars] = useState(false);
  const selectionMode = state && dialog !== 'new'
    ? (state.selectionMode ?? scenario.selection?.mode ?? 'CLASSIC')
    : selectionDefaults;
  const unrestrictedDiplomacy = state?.unrestrictedDiplomacy ?? diplomacyDefaults;
  useEffect(() => {
    if (state) {
      setSelectionDefaults(state.selectionMode ?? scenario.selection?.mode ?? 'CLASSIC');
      setDiplomacyDefaults(state.unrestrictedDiplomacy);
    }
  }, [state?.selectionMode, state?.unrestrictedDiplomacy]);
  useEffect(() => {
    if (!realmSelectable(setupScenario, realmId, selectionMode))
      chooseRealm(setupScenario.realms.find((r) => realmSelectable(setupScenario, r.id, selectionMode))!.id);
  }, [selectionMode, realmId, setupScenario]);
  const file = useRef<HTMLInputElement>(null);
  const actingRealm = state
    ? isBirthright15Campaign(state)
      ? playerCommandRealm15(state, scenario)
      : commandRealm(state, scenario)
    : null;
  useEffect(() => {
    if (state && actingRealm) {
      const dispute = !isBirthright15Campaign(state) && state.pendingDomainAction;
      setSelected(dispute ? dispute.checks[dispute.index]!.provinceId : domainFocus(state, actingRealm));
    }
  }, [actingRealm]);
  const notice = (text: string, error = false) => {
    setMessage(text);
    setIsError(error);
  };
  useEffect(() => {
    originalAudio.configure(original, settings, state ? 'campaign' : 'menu');
  }, [original, settings, state]);
  useEffect(() => {
    const interaction = (e: Event) => {
      originalAudio.unlock();
      if (e.type === 'pointerdown' && e.target instanceof Element) {
        const button = e.target.closest('button');
        if (button)
          originalAudio.effect(/^Open .+ council$/.test(button.title) ? 'council' : 'click');
      }
    };
    window.addEventListener('pointerdown', interaction, true);
    window.addEventListener('keydown', interaction, true);
    return () => {
      window.removeEventListener('pointerdown', interaction, true);
      window.removeEventListener('keydown', interaction, true);
      originalAudio.destroy();
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.add('original-presentation');
    for (const [name, id] of Object.entries({
      parchment: 'UI/DTURN_BK.PCX',
      button: 'UI/SCRLBTN0.PCX',
      buttonDown: 'UI/SCRLBTN1.PCX',
      dialog: 'UI/MARBLE01.PCX',
      toolbar: 'UI/DMAP_IC.PCX',
    }))
      document.documentElement.style.setProperty(
        '--original-' + name,
        `url("${assetUrl(original, id)}")`,
      );
    return () => document.documentElement.classList.remove('original-presentation');
  }, [original]);
  useEffect(() => {
    try {
      const restored = loadSettings();
      setSettings(restored);
      persistSettings(restored);
    } catch (e) {
      notice(
        `Settings could not be restored: ${e instanceof Error ? e.message : 'storage error'}`,
        true,
      );
    }
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => setMessage(''), 6500);
    return () => window.clearTimeout(t);
  }, [message]);
  async function persist(next: StoredCampaign, automatic = false) {
    const client = client15.current;
    if (!client) throw Error('The rules worker is unavailable.');
    saving.current++;
    try {
      // Queue before encoding, so a later short write can never overtake a long one.
      await saveCampaign(next, automatic, () => client.snapshot(next));
    } finally {
      saving.current--;
    }
  }
  /** Autosave only at the player's round boundary and one-off checkpoints. A failure
   * must remain visible even if a subsequent domain action posts its own message. */
  function accept(next: StoredCampaign, autosave: boolean) {
    setState(next);
    if (settings.autosave && autosave) {
      void persist(next, true).catch(e => {
        setAutosaveError(`Campaign continues, but autosave failed: ${e instanceof Error ? e.message : 'storage error'}`);
      });
    }
  }
  function issue(command: Command, report?: (next: Campaign) => void) {
    if (!state || isBirthright15Campaign(state) || working15.current || autoplaySession.current.status !== 'off') return false;
    if (!['ContinueCampaign', 'SetCampaignOptions', 'AcknowledgeCampaignScene', 'SetRealmControl'].includes(command.type) &&
      !playerControls(state, scenario, commandRealm(state, scenario))) return false;
    const result = applyCommand(
      state,
      scenario,
      command.type === 'ContinueCampaign' ||
        command.type === 'SetCampaignOptions' ||
        command.type === 'AcknowledgeCampaignScene' || command.type === 'SetRealmControl'
        ? state.playerRealm : commandRealm(state, scenario),
      command,
    );
    if (!result.ok) {
      originalAudio.effect('error');
      notice(result.error.detail ?? errors[result.error.code], true);
      return false;
    }
    accept(result.state, autosaveDue(state, result.state, scenario, command.type));
    if (result.state.seasonFlow?.phase === 'council' && result.state.outcome === 'ongoing')
      setCouncilOpen(true);
    if (command.type === 'CastRealmSpell') originalAudio.effect('magic');
    if (command.type === 'MoveArmy') {
      const army = result.state.armies.find((a) => a.id === command.armyId);
      if (army) setSelected(army.provinceId);
    }
    report?.(result.state);
    return true;
  }
  async function work15(work: PlayerWork15) {
    const client = client15.current;
    if (!client) throw Error('Birthright 1.5 character/handler content is unavailable.');
    await client.ready;
    return client.run(work);
  }
  async function endLegacySeason() {
    if (!state || isBirthright15Campaign(state) || working15.current ||
        autoplaySession.current.status !== 'off' || !playerControls(state, scenario, commandRealm(state, scenario))) return;
    working15.current = true;
    setBusy15(true);
    setEndingSeason(true);
    try {
      const { legacyState: next, legacyError: error } = await work15({ kind: 'legacy-end', state });
      if (error) throw Error(error.detail ?? errors[error.code]);
      if (!next) throw Error('The rules worker did not return a campaign.');
      accept(next, autosaveDue(state, next, scenario, 'EndTurn'));
      if (next.seasonFlow?.phase === 'council' && next.outcome === 'ongoing') setCouncilOpen(true);
    } catch (e) {
      originalAudio.effect('error');
      notice(e instanceof Error ? e.message : String(e), true);
    } finally {
      working15.current = false;
      setBusy15(false);
      setEndingSeason(false);
    }
  }
  async function issue15(input: PlayerCommand15 | CharacterEditCommand | AdventureHealthCommand15 | AdventureRunCommand15 | (() => Promise<PlayerCommand15>)) {
    if (!working15.current && typeof input !== 'function' && input.type === 'Court15' &&
      ['battle-auto', 'battle-save', 'battle-complete'].includes(input.request.kind))
      changeAutoplay('off');
    if (!state || !isBirthright15Campaign(state) || working15.current || autoplaySession.current.status !== 'off') return false;
    working15.current = true;
    setBusy15(true);
    try {
      const command = typeof input === 'function' ? await input() : input;
      if (command.type === 'CompleteCouncil15' && !state.courtActions15) {
        const [adventures, cards] = await Promise.allSettled([
          settings.adventures !== false ? adventureData() : undefined,
          settings.tacticalBattles !== false ? battleCards() : undefined,
        ]);
        command.adventures = adventures.status === 'fulfilled' ? adventures.value ?? false : false;
        if (cards.status === 'fulfilled' && cards.value) command.battleCards = cards.value;
        const unavailable = [adventures.status === 'rejected' && 'Adventures', cards.status === 'rejected' && 'Tactical Battles'].filter(Boolean);
        if (unavailable.length) notice(`Missing or invalid data for ${unavailable.join(' and ')}. Retry in Options.`, true);
      }
      const result = await work15({ kind: 'command', state, command });
      // Persist explicit checkpoints and receipts before exposing the new state.
      // A failed write leaves the pending encounter available for a retry.
      const durableAdventure = command.type === 'AdventureHealth15' || command.type === 'AdventureRun15' || (command.type === 'Court15' && command.request.kind === 'adventure-enable');
      const durableBattle = command.type === 'Court15' &&
        (command.request.kind === 'battle-save' ||
          (state.courtActions15?.state.military?.tactical?.pending?.encounter.version === 8 &&
            ['battle-complete', 'battle-auto'].includes(command.request.kind)));
      if (durableAdventure || durableBattle) await persist(result.state!);
      accept(result.state!, !durableAdventure && autosaveDue(state, result.state!, scenario, command.type));
      if(command.type==='AdventureRun15'&&command.request.kind==='return'&&state.adventureRun15?.pending?.version===30)
        setSeaPost(seawardReturn(result.state!.adventureRun15));
      if (command.type === 'AdventureRun15') notice(command.request.kind === 'return'
        ? lastExpedition15(result.state!.adventureRun15) ?? 'Expedition saved.'
        : command.request.kind === 'cancel' ? 'Reservation cancelled. No action spent.'
        : command.request.kind === 'enter' ? 'Adventure entry saved. All members start at full HP.'
        : 'Adventure progress saved to the manual campaign slot.');
      if (command.type === 'AdventureHealth15') notice(command.request.kind === 'commit'
        ? 'Adventure HP applied once and saved. No rewards or death changes.'
        : command.request.kind === 'discard' ? 'Health encounter discarded. Campaign HP unchanged.' : 'Health encounter checkpoint saved.');
      if (command.type === 'Court15' && command.request.kind === 'battle-save') {
        notice('Battle checkpoint saved to the manual campaign slot.');
      }
      setHaltOther15(false);
      if (command.type === 'SetRealmControl') {
        setSelected(domainFocus(result.state!, command.realmId));
        setHaltOther15(true);
      }
      const previousLogCount = (state.courtActions15?.checkpoint?.logOffset ?? 0) + state.log.length;
      const logStart = Math.max(0, previousLogCount - (result.state?.courtActions15?.checkpoint?.logOffset ?? 0));
      const dispatch = result.state?.log.slice(logStart).filter((e) => e.code.startsWith('event.') && e.realmId === state.playerRealm).at(-1);
      if (dispatch) notice(logText(dispatch, scenario, original.eventReports));
      if (result.state?.seasonFlow?.phase === 'council' && state.seasonFlow?.phase !== 'council') setCouncilOpen(true);
      return true;
    } catch (e) {
      notice(e instanceof Error ? e.message : String(e), true);
      return false;
    } finally {
      working15.current = false;
      setBusy15(false);
    }
  }
  async function closeAdventure() {
    if (working15.current) return;
    const pending = state && isBirthright15Campaign(state) ? state.adventureHealth15?.pending : undefined;
    if (pending && !await issue15({ type: 'AdventureHealth15', request: { kind: 'discard', id: pending.id } })) return;
    setAdventureSnapshot(undefined);
  }
  function changeAutoplay(status: AutoplayStatus) {
    setResumeLegacy(false);
    autoplaySession.current.set(status);
    setAutoplay(status);
    if (status === 'running') {
      setCouncilOpen(false);
      setDialog(null);
      setToolkitOpen(false);
      setHaltOther15(false);
    } else if (status === 'off') {
      setHaltOther15(true);
      if (!working15.current && state?.seasonFlow?.phase === 'council') setCouncilOpen(true);
    }
  }
  useEffect(() => {
    const session = autoplaySession.current;
    const automatic = autoplay === 'running';
    if (!state || state.outcome !== 'ongoing' || (!automatic && !resumeLegacy) || busy15 || dialog || toolkitOpen || councilOpen ||
      (isBirthright15Campaign(state) && (state.adventureHealth15?.pending || state.adventureRun15?.pending))) return;
    if (!automatic && (isBirthright15Campaign(state) || state.seasonFlow?.phase !== 'actions' ||
      state.pendingDomainAction || !state.domainTurn ||
      playerControls(state, scenario, state.domainTurn.order[state.domainTurn.cursor] ?? state.playerRealm))) {
      setResumeLegacy(false); setHaltOther15(false); return;
    }
    const timer = window.setTimeout(() => {
      if ((automatic && session.status !== 'running') || working15.current) return;
      working15.current = true;
      setBusy15(true);
      const commit = (result: Awaited<ReturnType<typeof work15>>) => {
          const next = result.state ?? result.legacyState!;
          accept(next, autosaveDue(state, next, scenario));
          if (next.outcome !== 'ongoing' || (isBirthright15Campaign(next) && next.courtActions15?.state.military?.tactical?.pending)) {
            session.set('off');
            setAutoplay('off');
            setHaltOther15(true);
          }
          if (session.status === 'off' && next.seasonFlow?.phase === 'council') setCouncilOpen(true);
      };
      // Yield after each atomic decision, including at Fast speed, to honor the stop latch.
      const work = { kind: 'autoplay' as const, state };
      const pending = automatic ? session.step(() => work15(work), commit) : work15(work).then(commit);
      void pending.catch((e) => {
        setResumeLegacy(false);
        setAutoplay(session.status);
        notice(`Autoplay paused: ${e instanceof Error ? e.message : String(e)}`, true);
      }).finally(() => {
        working15.current = false;
        setBusy15(false);
      });
    }, AUTOPLAY_DELAY[autoplaySpeed]);
    return () => window.clearTimeout(timer);
  }, [state, autoplay, autoplaySpeed, busy15, dialog, toolkitOpen, councilOpen, resumeLegacy]);
  useEffect(() => {
    if (dialog === 'editor' && autoplaySession.current.status !== 'off') changeAutoplay('off');
    else if (dialog && autoplaySession.current.status === 'running') changeAutoplay('paused');
  }, [dialog]);
  useEffect(() => () => autoplaySession.current.set('off'), []);
  async function start() {
    if (working15.current) return;
    changeAutoplay('off');
    const value = Number(seed);
    if (seed.trim() === '' || !Number.isInteger(value) || value < 0 || value > 4294967295) {
      notice('Enter a whole campaign seed from 0 to 4294967295.', true);
      return;
    }
    try {
      working15.current = true;
      setBusy15(true);
      const realm = setupScenario.realms.find(r => r.id === realmId);
      const court = prepareCourt(courtForFaction(Number(realm?.original?.index)));
      const exact = domain15
        ? await work15({
            kind: 'create',
            realmId,
            mode: management15,
            options: {
              seed: value,
              ruleset,
              selectionMode,
              victoryTarget,
              regentId,
              difficulty,
              eventOptions: eventDefaults,
              unrestrictedDiplomacy,
              allowLandedVassalIncorporation: incorporationDefault,
              gorgonAnuireDiplomacy,
              expireIdleWars: ruleset === 'ENHANCED' && expireIdleWars,
              allowProvinceBids,
            },
          })
        : null;
      const next =
        exact?.state ??
        createCampaign(
          legacyScenario,
          realmId,
          value,
          ruleset,
          selectionMode,
          victoryTarget,
          regentId,
          difficulty,
          eventDefaults,
          unrestrictedDiplomacy,
        );
      await court;
      accept(next, true);
      setCampaignSession((n) => n + 1);
      setCouncilOpen(true);
      setSelected(domainFocus(next));
      setPanel('province');
      setDialog(null);
    } catch (e) {
      notice(e instanceof Error ? e.message : String(e), true);
    } finally {
      working15.current = false;
      setBusy15(false);
    }
  }
  async function restore(source: string | File | { automatic: boolean }, startVisit = false) {
    if (working15.current) throw Error('Finish the current order before loading another campaign.');
    changeAutoplay('off');
    working15.current = true;
    setBusy15(true);
    setLoadError('');
    try {
      const decode = async (text: string) => {
        const result = await work15({ kind: 'load', text });
        const loaded = result.state ?? result.legacyState;
        if (!loaded) throw Error('The rules worker did not return a campaign.');
        if (!isBirthright15Campaign(loaded) && !loaded.recentHistory)
          return enableRecentLegacyHistory(loaded);
        return loaded;
      };
      let next: StoredCampaign, recovery = '';
      if (typeof source === 'string') next = await decode(source);
      else if (source instanceof File) {
        if (source.size > MAX_CAMPAIGN_BYTES) throw Error('Campaign file exceeds the supported size.');
        next = await decode(await source.text());
      } else {
        let world = loadRules === 'legacy' ? legacyScenario : standard;
        try {
          let text: string;
          try {
            text = await readCampaign(world, source.automatic);
          } catch (error) {
            if (!(error instanceof EmptyCampaignSlot) || loadRules !== 'auto' || world === legacyScenario) throw error;
            world = legacyScenario;
            text = await readCampaign(world, source.automatic);
          }
          next = await decode(text);
        } catch (error) {
          // Both generations must pass the same scenario, overlay and replay checks.
          try {
            next = await decode(await readCampaign(world, source.automatic, true));
          } catch {
            throw error;
          }
          recovery = `Restored the previous ${source.automatic ? 'autosave' : 'manual save'}. The latest could not be loaded: ${error instanceof Error ? error.message : 'invalid data'}`;
        }
      }
      if (startVisit) {
        await persist(next);
        setVisitOpen(isBirthright15Campaign(next) && !!next.adventureRun15?.pending);
      }
      if (next.seasonFlow?.phase === 'council') {
        const world = isBirthright15Campaign(next) ? standard : legacyScenario;
        const realm = world.realms.find(r => r.id === next.playerRealm);
        await prepareCourt(courtForFaction(Number(realm?.original?.index)));
      }
      setState(next);
      setCampaignSession((n) => n + 1);
      // Restoring a manual checkpoint between foreign actions must not
      // consume the next one before the player can inspect the loaded state.
      const manual = source instanceof File || (typeof source !== 'string' && !source.automatic);
      setHaltOther15(manual && isBirthright15Campaign(next) &&
        next.seasonFlow?.phase === 'actions' && canAdvanceOther15(next, standard));
      setCouncilOpen(next.seasonFlow?.phase === 'council');
      setSelected(domainFocus(next));
      setDialog(null);
      if (!startVisit) notice(recovery || 'Your campaign has been restored.', !!recovery);
    } finally {
      working15.current = false;
      setBusy15(false);
    }
  }
  const [openingTest, setOpeningTest] = useState(!!adventureStart);
  const [testError, setTestError] = useState('');
  useEffect(() => {
    if (!adventureStart) return;
    let active = true;
    void adventureStart.load(scenario)
      .then(text => { if (active) return restore(text, true); })
      .then(() => { if (active) setOpeningTest(false); })
      .catch(error => { if (active) setTestError(String(error.message ?? error)); });
    return () => { active = false; };
  }, [adventureStart, scenario]);
  async function load(source: File | { automatic: boolean }) {
    try {
      await restore(source);
    } catch (e) {
      setLoadError(`${source instanceof File ? 'Import' : 'Load'} failed: ${e instanceof Error ? e.message : 'invalid save'}`);
    }
  }
  async function save() {
    if (!state) return;
    try {
      await persist(state);
      notice(`Campaign saved locally · ${season(state.turn)}.`);
    } catch (e) {
      notice(`Save failed: ${e instanceof Error ? e.message : 'storage error'}`, true);
    }
  }
  async function exportFile() {
    if (!state) return;
    setLoadError('');
    try {
      const client = client15.current;
      if (!client) throw Error('The rules worker is unavailable.');
      downloadCampaign(state, await client.snapshot(state));
    } catch (e) {
      setLoadError(`Export failed: ${e instanceof Error ? e.message : 'invalid save'}`);
    }
  }
  const court15 = active15 ? state.courtActions15?.state : undefined;
  function changeMode(mode: 'adventures' | 'tacticalBattles', enabled: boolean) {
    if (!active15 || !court15) {
      changeSettings({ ...settings, [mode]: enabled });
      return;
    }
    void issue15(async () => {
      const authorization = playerAuthorization15(state, scenario, undefined, state.playerRealm);
      if (mode === 'adventures') {
        if (enabled && !court15.adventures)
          return { type: 'Court15', request: { kind: 'adventure-enable', authorization, ...await adventureData() } };
        return { type: 'Court15', request: { kind: 'adventure-policy', authorization, enabled } };
      }
      return { type: 'Court15', request: { kind: 'battle-policy', authorization, enabled, battleVersion: 8,
        ...(enabled && !court15.military?.tactical?.cards ? { cards: await battleCards() } : {}) } };
    });
  }
  function changeSettings(next: Settings) {
    // Apply within the user gesture, including resume after an autoplay rejection.
    originalAudio.configure(original, next, state ? 'campaign' : 'menu');
    originalAudio.unlock();
    setSettings(next);
    try {
      persistSettings(next);
    } catch (e) {
      notice(
        `Settings could not be saved: ${e instanceof Error ? e.message : 'storage error'}`,
        true,
      );
    }
  }
  if (openingTest) return <main className="setup-screen">
    <h1>{adventureStart?.name}</h1>
    {testError ? <p role="alert">{testError}</p> : <p role="status">Checking the campaign and replaying the expedition…</p>}
    <a className="adv-tests-back" href="/adventures">‹ Adventures</a>
  </main>;
  const autoplayControls = state && !councilOpen && !toolkitOpen &&
    !(isBirthright15Campaign(state) && (state.courtActions15?.state.military?.tactical?.pending || state.adventureRun15?.pending || state.adventureHealth15?.pending)) && (
      <AutoplayControls state={state} scenario={scenario} pack={original}
        status={autoplay} speed={autoplaySpeed} busy={busy15}
        change={changeAutoplay} onSpeed={setAutoplaySpeed}
        halted={isBirthright15Campaign(state) ? haltOther15 : (state.seasonFlow?.phase==='actions' && !state.pendingDomainAction && !!state.domainTurn &&
          !playerControls(state, scenario, state.domainTurn.order[state.domainTurn.cursor] ?? state.playerRealm))}
        onContinue={() => { setHaltOther15(false); if (!isBirthright15Campaign(state)) setResumeLegacy(true); }}
        save={save} />
    );
  const autoplayButton = autoplay === 'off' && autoplayControls;
  return (
    <PercentageOdds.Provider value={settings.percentageOdds ?? false}>
    <HDControls15.Provider value={hdControls}>
    <div
      ref={gameSurface}
      data-display={settings.fullHD ? 'full-hd' : 'window'}
      data-rules={hdControls ? '1.5' : 'legacy'}
      className={`app ${state ? 'campaign-active' : ''} ${autoplay !== 'off' ? 'autoplay-enabled' : ''} ${settings.largeText ? 'large-text' : ''}`}
      data-original-assets="ready"
    >
      {(adventureStart?.party||adventureStart?.soloCourt)&&state&&isBirthright15Campaign(state)&&overlays15&&!state.adventureRun15?.pending&&!state.adventureRun15?.receipts.length&&
        <main className="adv-staging"><div><a href="/adventures">‹ All adventures</a>
        <AdventureSites15 state={state} scenario={scenario} overlays={overlays15} busy={busy15} issue={issue15} onOpen={()=>setVisitOpen(true)} quick={adventureStart.name} solo={adventureStart.soloCourt}/>
        </div></main>}
      {seaPost&&<SeawardLetter post={seaPost} close={()=>setSeaPost(undefined)}/>}
      {adventureStart && !visitOpen && <a className="adv-tests-back" href="/adventures">‹ Adventures</a>}
      {!state ? (
        <ClassicMainMenu
          pack={original}
          onAction={(action) => {
            if (action === 'quit') setDialog('help');
            else if (action !== 'return' && action !== 'save') setDialog(action);
          }}
        />
      ) : isBirthright15Campaign(state) && overlays15 ? (
        <Birthright15CampaignView
          editorOpen={dialog==='editor'||dialog==='menu'||dialog==='load'||toolkitOpen||!!adventureSnapshot||!!state.adventureHealth15?.pending||!!state.adventureRun15?.pending}
          key={campaignSession}
          state={state}
          scenario={scenario}
          overlays={overlays15}
          pack={original}
          selected={selected}
          onSelect={setSelected}
          overlay={overlay}
          onOverlay={setOverlay}
          settings={settings}
          busy={busy15 || autoplay !== 'off'}
          autoplayActive={autoplay !== 'off'}
          autoplayButton={autoplayButton}
          haltAI={haltOther15}
          issue={issue15}
          onAdventureVisit={() => setVisitOpen(true)}
          work={async (work) => {
            if (working15.current) throw Error('Finish the current validated operation first.');
            working15.current = true;
            setBusy15(true);
            try {
              return await work15(work);
            } finally {
              working15.current = false;
              setBusy15(false);
            }
          }}
          councilOpen={councilOpen && !toolkitOpen}
          onToolkit={() => setToolkitOpen(true)}
          onCouncilOpen={() => { if (autoplay === 'off') setCouncilOpen(true); }}
          onCouncilClose={() => {
            if (state.seasonFlow?.phase === 'council')
              void issue15({ type: 'CompleteCouncil15' }).then((ok) => {
                if (ok) setCouncilOpen(false);
              });
            else setCouncilOpen(false);
          }}
          save={save}
          open={setDialog}
        />
      ) : !isBirthright15Campaign(state) ? (
        <ClassicCampaign
          key={campaignSession}
          homeRealm={state.playerRealm}
          pack={original}
          state={
            actingRealm === state.playerRealm ? state : { ...state, playerRealm: actingRealm! }
          }
          scenario={scenario}
          selected={selected}
          panel={panel}
          overlay={overlay}
          settings={settings}
          observeOnly={autoplay !== 'off' || busy15}
          autoplayButton={autoplayButton}
          endingSeason={endingSeason}
          onSelect={setSelected}
          onPanel={setPanel}
          onOverlay={setOverlay}
          councilOpen={councilOpen && autoplay === 'off' && !toolkitOpen}
          onToolkit={() => setToolkitOpen(true)}
          onCouncilOpen={() => {
            if (autoplaySession.current.status === 'off' && !working15.current) setCouncilOpen(true);
          }}
          onCouncilClose={() => {
            if (state.seasonFlow?.phase === 'council') {
              if (!playerControls(state, scenario, commandRealm(state, scenario))) {
                setCouncilOpen(false);
                changeAutoplay('paused');
                return;
              }
              if (issue({ type: 'CompleteCouncil' })) setCouncilOpen(false);
            } else setCouncilOpen(false);
          }}
          issue={(command, report) => command.type === 'EndTurn' ? void endLegacySeason() : issue(command, report)}
          save={save}
          open={setDialog}
          mainMenu={() => {
            if (working15.current) return;
            setState(null);
            setCouncilOpen(false);
            setDialog(null);
          }}
        />
      ) : (
        <p role="alert">Exact overlay content is required to display this campaign.</p>
      )}
      {autoplay !== 'off' && autoplayControls}
      {toolkitOpen && state && <DMToolkit state={state} scenario={scenario} pack={original}
        busy={busy15} onClose={() => setToolkitOpen(false)} change={async (realmId, mode) => {
          const ok = isBirthright15Campaign(state) ? await issue15({ type: 'SetRealmControl', realmId, mode }) :
            issue({ type: 'SetRealmControl', realmId, mode });
          if (ok) setSelected(domainFocus(state, realmId));
          return ok;
        }} />}
      {import.meta.env.DEV && AdventureReview && state && isBirthright15Campaign(state) && overlays15 &&
        (window.__adventureRegression || state.adventureHealth15?.pending) && <>
        <button style={{position:'fixed',bottom:64,right:10,zIndex:30,fontSize:11}}
          disabled={busy15 || autoplay !== 'off' || !!adventureSnapshot || !!state.adventureRun15?.pending || !!state.courtActions15?.state.military?.tactical?.pending}
          onClick={() => { try {
            const pending = state.adventureHealth15?.pending;
            const captured = pending ? validateAdventureParticipant(pending.participant) : adventureParticipant(state, scenario, overlays15);
            setAdventureSnapshot(captured);
            setAdventureHealthReason(pending ? undefined : adventureHealthBlockReason15(state, scenario, captured));
          } catch (e) { notice(String(e), true); } }}>{state.adventureHealth15?.pending ? 'Resume health encounter' : 'Adventure with live character'}</button>
        {adventureSnapshot && <Modal title="Ruidewash encounter review" className="adv-review-modal"
          style={{width:'100vw',maxWidth:'none',height:'100dvh',maxHeight:'none',margin:0,inset:0,border:0}}
          onClose={() => { void closeAdventure(); }}><div className="adv-campaign-overlay"><Suspense fallback={<><p>Opening first guard encounter…</p><button disabled={busy15} onClick={() => { void closeAdventure(); }}>Return without applying HP</button></>}>
          <AdventureReview participant={adventureSnapshot} onClose={() => { void closeAdventure(); }} health={{
            pending: state.adventureHealth15?.pending, reason: adventureHealthReason, busy: busy15,
            begin: async world => issue15({ type: 'AdventureHealth15', request: { kind: 'begin', participant: adventureSnapshot.fingerprint, world: JSON.parse(JSON.stringify(world)) } }),
            save: async replay => {
              const pending = state.adventureHealth15?.pending;
              return !!pending && await issue15({ type: 'AdventureHealth15', request: { kind: 'save', id: pending.id, replay: JSON.parse(JSON.stringify(replay)) } });
            },
            commit: async (replay, result) => {
              const pending = state.adventureHealth15?.pending;
              const ok = !!pending && await issue15({ type: 'AdventureHealth15', request: { kind: 'commit', id: pending.id, replay: JSON.parse(JSON.stringify(replay)), result: JSON.parse(JSON.stringify(result)) } });
              if (ok) setAdventureSnapshot(undefined);
              return ok;
            },
          }} />
        </Suspense></div></Modal>}
      </>}
      {state && isBirthright15Campaign(state) && state.adventureRun15?.pending && <>
        {visitOpen ? <Modal title={byVersion(state.adventureRun15.pending.version)?.title ?? (state.adventureRun15.pending.version === 4 ? 'Ruidewash tutorial expedition' : state.adventureRun15.pending.version === 5 ? 'Rose Palace expedition' : 'Malentor campaign entrance visit')} className="adv-review-modal"
          style={{width:'100vw',maxWidth:'none',height:'100dvh',maxHeight:'none',margin:0,inset:0,border:0}}
          onClose={() => { if (!busy15) { if (visitClose.current) void visitClose.current(); else setVisitOpen(false); } }}>
          <div className="adv-campaign-overlay"><Suspense fallback={<><p>Opening saved Adventure...</p><button disabled={busy15} onClick={() => setVisitOpen(false)}>Close viewer</button></>}>
            <AdventureReview scene={byVersion(state.adventureRun15.pending.version)?.pack ?? (state.adventureRun15.pending.version === 4 ? 'TUTOR' : state.adventureRun15.pending.version === 5 ? 'NOWEL_KW' : 'DOOM_MW')} onClose={() => setVisitOpen(false)} visit={{
              pending: state.adventureRun15.pending, busy: busy15,
              registerClose: fn => { visitClose.current = fn; },
              enter: () => issue15({ type: 'AdventureRun15', request: { kind: 'enter', id: state.adventureRun15!.pending!.id } }),
              save: replay => issue15({ type: 'AdventureRun15', request: { kind: 'save', id: state.adventureRun15!.pending!.id, replay: JSON.parse(JSON.stringify(replay)) } }),
              end: replay => issue15({ type: 'AdventureRun15', request: { kind: 'return', id: state.adventureRun15!.pending!.id, ...(replay === undefined ? {} : { replay: JSON.parse(JSON.stringify(replay)) }) } }),
              cancel: () => issue15({ type: 'AdventureRun15', request: { kind: 'cancel', id: state.adventureRun15!.pending!.id } }),
            }} />
          </Suspense></div>
        </Modal> : <section aria-label="Saved Adventure visit" className="adv-pending-visit">
          <p>{byVersion(state.adventureRun15.pending.version)?.title ?? (state.adventureRun15.pending.version === 4 ? 'Ruidewash tutorial' : state.adventureRun15.pending.version === 5 ? 'Rose Palace' : 'Malentor entrance')}: {state.adventureRun15.pending.stage === 'prepared' ? 'Reserved. Entry has not spent the action.' : 'Saved. Resume at the last saved position; entry has already spent its action.'}</p>
          <button disabled={busy15} onClick={() => setVisitOpen(true)}>Resume Adventure</button>
          <button disabled={busy15} onClick={() => void issue15({ type: 'AdventureRun15', request: { kind: state.adventureRun15!.pending!.stage === 'prepared' ? 'cancel' : 'return', id: state.adventureRun15!.pending!.id } })}>
            {state.adventureRun15.pending.stage === 'prepared' ? 'Cancel reservation' : 'End saved visit and return'}
          </button>
        </section>}
      </>}
      {state && isBirthright15Campaign(state) && state.adventureHealth15?.pending && !adventureSnapshot && <section
        aria-label="Pending health encounter" style={{ position: 'fixed', right: 10, bottom: 108, zIndex: 31,
          maxWidth: 340, padding: 12, background: '#25291e', color: '#f2e7d1', border: '1px solid #a08445' }}>
        <p>Health encounter paused. Campaign HP has not been applied.</p>
        <button disabled={busy15} onClick={() => { void closeAdventure(); }}>Discard health encounter</button>
      </section>}
      {endingSeason ? <div className="toast" role="status">Resolving domain actions…</div> : (message || autosaveError) && (
        <div className={`toast ${isError || autosaveError ? 'error' : ''}`} role={isError || autosaveError ? 'alert' : 'status'}>
          {[autosaveError, message].filter(Boolean).join(' ')}
          <button aria-label="Dismiss notification" onClick={() => { setMessage(''); setAutosaveError(''); }}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}
      {dialog === 'editor' && state && overlays15 && <CharacterEditor
        state={state} scenario={scenario} overlays={overlays15} pack={original} busy={busy15}
        onClose={() => setDialog(null)} onApply={async (command) => {
          if (isBirthright15Campaign(state)) return issue15(command);
          const result=applyCommand(state,scenario,state.playerRealm,command,overlays15);
          if (!result.ok) throw Error(result.error.detail);
          accept(result.state, true); return true;
        }} />}
      {state?.eventOptions.gorgonPlot &&
        state.pendingGorgonScenes[0] &&
        !dialog &&
        !councilOpen && autoplay === 'off' && (
          <GorgonScene
            key={`gorgon-${campaignSession}-${state.pendingGorgonScenes[0]}`}
            stage={state.pendingGorgonScenes[0]}
            pack={original}
            consequence={isBirthright15Campaign(state)
              ? state.log.filter((e) => e.code === 'event.gorgon-plot' && e.data.stage === state.pendingGorgonScenes[0]).map((e) => logText(e, scenario)).at(-1)
              : undefined}
            onContinue={() =>
              isBirthright15Campaign(state)
                ? void issue15({ type: 'AcknowledgeCampaignScene', stage: state.pendingGorgonScenes[0]! })
                : issue({ type: 'AcknowledgeCampaignScene', stage: state.pendingGorgonScenes[0]! })
            }
          />
        )}
      {!dialog && updates && <UpdateNotice updates={updates} pack={original} />}
      {dialog === 'menu' && (
        <ClassicMainMenu
          pack={original}
          inGame
          onAction={(action) => {
            if (action === 'return') setDialog(null);
            else if (action === 'save') {
              save();
              setDialog(null);
            } else if (action === 'quit') {
              if (working15.current) return;
              setState(null);
              setCouncilOpen(false);
              setDialog(null);
            } else setDialog(action);
          }}
        />
      )}
      {dialog && dialog !== 'menu' && dialog !== 'editor' && (
        <Modal
          title={
            {
              new: 'Choose your birthright',
              load: 'Restore your reign',
              settings: 'Options',
              help: 'The regent’s field guide',
              menu: 'The royal council',
            }[dialog]
          }
          onClose={() => {
            if (dialog === 'load' && busy15) return;
            setLoadError('');
            setDialog(null);
          }}
          wide={dialog === 'new'}
          className={
            dialog === 'settings' ? 'options-dialog' : dialog === 'new' ? 'new-game-dialog' :
              dialog === 'load' && hdControls ? 'load-dialog' : ''
          }
          style={
            dialog === 'settings' || dialog === 'new' || (dialog === 'load' && hdControls)
              ? strategicMaterials(original) : undefined
          }
        >
          {autoplay !== 'off' && <button onClick={() => changeAutoplay('off')}>Take Control</button>}
          {dialog === 'new' && (
            <NewGamePanel
              scenario={setupScenario}
              pack={original}
              realmId={realmId}
              onRealm={chooseRealm}
              regentId={regentId}
              onRegent={setRegentId}
              ruleset={ruleset}
              onRuleset={setRuleset}
              seed={seed}
              onSeed={setSeed}
              victoryTarget={victoryTarget}
              onVictoryTarget={setVictoryTarget}
              onStart={start}
              selectionMode={selectionMode}
              onAccess={setSelectionDefaults}
              onBack={() => setDialog(state ? 'menu' : null)}
              domain15={domain15}
              onDomain15={setDomain15}
              management15={management15}
              onManagement15={setManagement15}
              available15={!!overlays15}
              busy={busy15}
              unavailable15={overlayError15}
              allowProvinceBids={allowProvinceBids}
              onProvinceBids={setAllowProvinceBids}
              allowIncorporation={incorporationDefault}
              onIncorporation={setIncorporationDefault}
              gorgonAnuireDiplomacy={gorgonAnuireDiplomacy}
              onGorgonDiplomacy={setGorgonAnuireDiplomacy}
              expireIdleWars={expireIdleWars}
              onExpireIdleWars={setExpireIdleWars}
              eventOptions={eventDefaults}
              difficulty={difficulty}
              onCampaignChange={(options, level) => { setEventDefaults(options); setDifficulty(level); }}
            />
          )}
          {dialog === 'load' && (
            <>
              <p>{window.regency ? 'Campaigns are saved in your local Regency Engine folder.' :
                'Campaigns are stored in this browser on this device.'}</p>
              {busy15 && <p role="status">Checking saved campaign data…</p>}
              {standard !== legacyScenario && <label>Saved campaign rules{' '}
                <select disabled={busy15} value={loadRules}
                  onChange={event => { setLoadRules(event.target.value); setLoadError(''); }}>
                  <option value="auto">Birthright 1.5 first, then Legacy</option>
                  <option value="1.5">Birthright 1.5</option>
                  <option value="legacy">Legacy</option>
                </select>
              </label>}
              {loadError && <p role="alert">{loadError}</p>}
              {state && (
                <button className="menu-action" disabled={busy15} onClick={exportFile}>
                  Export campaign file
                </button>
              )}
              <button className="menu-action" disabled={busy15} onClick={() => load({ automatic: false })}>
                <Icon name="save" />
                Load manual save
              </button>
              <button className="menu-action" disabled={busy15} onClick={() => load({ automatic: true })}>
                <Icon name="scroll" />
                Load autosave
              </button>
              <hr />
              <button className="menu-action" disabled={busy15} onClick={() => file.current?.click()}>
                Import campaign file
              </button>
              <input
                ref={file}
                hidden
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  void load(f);
                  e.target.value = '';
                }}
              />
            </>
          )}
          {dialog === 'settings' && (
            <OptionsPanel
              updates={updates}
              pack={original}
              settings={settings}
              onChange={changeSettings}
              onClose={() => setDialog(null)}
              eventOptions={state?.eventOptions ?? eventDefaults}
              difficulty={state?.difficulty ?? difficulty}
              activeCampaign={Boolean(state)}
              campaignBusy={busy15 || autoplay !== 'off'}
              campaignModes={!state || active15 ? {
                adventures: court15 ? !!court15.adventures && !court15.adventuresDisabled : settings.adventures !== false,
                tacticalBattles: court15 ? !!court15.military?.tactical?.enabled : settings.tacticalBattles !== false,
              } : undefined}
              onModeChange={changeMode}
              selectionMode={selectionMode}
              unrestrictedDiplomacy={unrestrictedDiplomacy}
              allowIncorporation={state?.allowLandedVassalIncorporation ?? incorporationDefault}
              incorporationAvailable={!state || isBirthright15Campaign(state)}
              gorgonAnuireDiplomacy={active15 ? state.gorgonAnuireDiplomacy
                : !state && domain15 ? gorgonAnuireDiplomacy : undefined}
              onGorgonDiplomacy={(enabled) => {
                if (active15) void issue15({ type: 'SetCampaignOptions', gorgonAnuireDiplomacy: enabled });
                else if (!state) setGorgonAnuireDiplomacy(enabled);
              }}
              expireIdleWars={state
                ? (active15 && state.ruleset === 'ENHANCED' ? state.expireIdleWarsFrom !== undefined : undefined)
                : (domain15 && ruleset === 'ENHANCED' ? expireIdleWars : undefined)}
              onExpireIdleWars={(enabled) => {
                if (active15) void issue15({ type: 'SetCampaignOptions', expireIdleWars: enabled });
                else if (!state) setExpireIdleWars(enabled);
              }}
              onIncorporation={(allowed) => {
                if (state && isBirthright15Campaign(state))
                  void issue15({
                    type: 'Court15',
                    request: {
                      kind: 'incorporation-option',
                      allowed,
                      authorization: playerAuthorization15(
                        state,
                        scenario,
                        undefined,
                        state.playerRealm,
                      ),
                    },
                  });
                else if (!state) setIncorporationDefault(allowed);
              }}
              onAccessChange={(mode, diplomacy) => {
                if (state && isBirthright15Campaign(state)) {
                  notice(
                    'Existing Birthright 1.5 campaign access is preserved. Choose faction access when starting a new campaign.',
                    true,
                  );
                  return;
                }
                if (state)
                  issue({
                    type: 'SetCampaignOptions',
                    selectionMode: mode,
                    unrestrictedDiplomacy: diplomacy,
                  });
                else {
                  setSelectionDefaults(mode);
                  setDiplomacyDefaults(diplomacy);
                }
              }}
              onCampaignChange={(eventOptions, nextDifficulty) => {
                if (state && isBirthright15Campaign(state)) {
                  void issue15({ type: 'SetCampaignOptions', eventOptions, difficulty: nextDifficulty });
                  return;
                }
                if (state)
                  issue({ type: 'SetCampaignOptions', eventOptions, difficulty: nextDifficulty });
                else {
                  setEventDefaults(eventOptions);
                  setDifficulty(nextDifficulty);
                }
              }}
            />
          )}
          {dialog === 'help' && (
            <div className="guide">
              <p>Each season has three action rounds. GB are Gold Bars from your treasury. RP are Regency Points you can spend to influence the outcome.</p>
              <ol>
                <li><strong>Choose a campaign.</strong> Birthright 1.5 includes tactical battles and Adventures. Faction access changes the list of domains. The rules profile controls how wars persist.</li>
                <li><strong>Give an order.</strong> Choose an action and select a target on the map or in the lists. Review the price and possible opposition before confirming. A failed roll can still cost resources.</li>
                {state && !active15 ? <>
                  <li><strong>Manage your realm.</strong> Hear the Council, check Maintenance and collect taxes. Review expenses before selecting actions. Open the GB or RP beside your portrait to inspect accounts or the regent.</li>
                  <li><strong>March.</strong> Click a province, choose your army and point to a green border for the price. Click open ground inside it to march. A risky move needs confirmation. Escape cancels the selection.</li>
                  <li><strong>Answer opposition.</strong> The original order is already paid. Commit RP or pass for free. Closing the window leaves the decision pending. Use Respond to return.</li>
                  <li><strong>Pass.</strong> Hold Action gives up one opportunity. End season passes the remaining actions for the realms you command.</li>
                </> : <>
                <li><strong>Check pending orders.</strong> Closing an order leaves any reservation in place. Reopen it from the map to confirm or cancel before commitment. Answer other rulers before moving on.</li>
                <li><strong>March in 1.5.</strong> Left-click your figure to see its stack. Point at a green-bordered neighbor to check the price. Click open ground there to move the whole stack immediately. Escape cancels the selection. Use Armies for longer routes or to split troops.</li>
                <li><strong>Command a battle.</strong> Eligible battles let you command or choose automatic resolution. Change Tactical Battles in Options.</li>
                <li><strong>Go on Adventure.</strong> Choose Adventure to visit a discovered site or play the tutorial. Preparing is free. Entry costs one action. Injuries carry back to court.</li>
                <li><strong>Finish your action.</strong> Unused opportunities for this round are lost. Check taxes, payroll and maintenance at season’s end.</li>
                </>}
              </ol>
              <p>Use P to inspect a province, Ctrl+S to save, F1 for help and Escape to close a window. Export a copy from Load Saved Game.</p>
            </div>
          )}
        </Modal>
      )}
    </div>
    </HDControls15.Provider>
    </PercentageOdds.Provider>
  );
}
