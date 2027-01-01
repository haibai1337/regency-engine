import { CampaignBattleDecision15 } from './CampaignBattle15';
import {
  ArmyMeeting15, BattleReport15, localArmies15, pendingBattleNotices15, playerBattleReports15,
} from './MilitaryNotices15';
import { SierraChoiceList15 } from './SierraChoiceList15';
import { AdventureSites15 } from './AdventureSites15';
import { useEffect, useMemo, useState, useRef } from 'react';
import {
  actionOpportunitySummary15,
  canAdvanceOther15,
  sourcePotential,
  playerCommandRealm15,
  playerControls,
  isTitleOrder15,
  formatGold,
  formatRegency,
  maintenanceBoundary15,
  playerAuthorization15,
  responseAuthorization15,
  rulingRegent,
  campaignCharacter,
  strategicArmy,
  strategicStacks,
  observedForces15,
  charterBetween,
  dmControls,
  type Birthright15Campaign as State,
  type Scenario,
  type CharacterOverlays35,
  type PlayerCommand15,
  type AdventureRunCommand15,
  type DevelopmentOrder15,
} from '../../../packages/core';
import { MapPanel, ProvinceFortifications, ProvincePalaces15 } from './MapPanel';
import { mapMarch15 } from './map-march15';
import { CampaignOutcome15 } from './CampaignOutcome15';
import { CouncilScreen } from './CouncilScreen';
import { Maintenance15Panel, MaintenanceScreen15 } from './Maintenance15Panel';
import { courtOptions15, palaceAt15, palaceSites15 } from './sierra-development15';
import { Orders15, Court15 } from './Birthright15CampaignView';
import { Diplomacy15Panel } from './Diplomacy15Panel';
import { Espionage15Panel } from './Espionage15Panel';
import { ForgeLeyLine15Panel, TradeRoute15Panel } from './LeyTrade15Panels';
import { RealmSpell15Panel } from './RealmSpell15Panel';
import { originalAudio } from './audio';
import { espionageKinds15 } from './SierraOrderWorkflow15';
import { RegencyBidding15 } from './RegencyBidding15';
import { War15Panel, Military15Panel, militaryReportText15 } from './Military15Panel';
import { Title15Panel, Vassals15Panel } from './Fealty15Panels';
import { Modal } from './Modal';
import { SierraActionIcon, StrategicImage, strategicMaterials } from './StrategicArt';
import { CharacterPortrait } from './CharacterPortrait';
import {
  SIERRA_ACTIONS15,
  delegatedActions15,
  actionForOrder15,
  orderName15,
  assetName15,
  streamName15,
  confirmedOrderStep15,
  orderResponder15,
  realmName15,
  provinceName15,
  type SierraAction15,
} from './sierra-navigation15';
import type { OriginalAssets } from './original-assets';
import type { MapOverlay, RoadPreview15 } from '../../../packages/rendering/types';
import { realmMagicView15 } from '../../../packages/rendering/realm-magic15';
import type { Settings } from './storage';
import type { PlayerWork15, PlayerWorkResult15 } from './player-worker15';
import { season, actionRound, logText, campaignEventImpact15 } from '../../../packages/ui/strings';

export type SierraProps15 = {
  editorOpen?:boolean;
  delegatedActor?: string;
  mapPick?: { id: string };
  state: State;
  actingRealm?: string;
  onVassals?: () => void;
  onAdventureVisit?: () => void;
  onUnitInspectionChange?: (open: boolean) => void;
  scenario: Scenario;
  overlays: CharacterOverlays35;
  pack: OriginalAssets;
  selected: string;
  onSelect: (s: string) => void;
  overlay: MapOverlay;
  onOverlay: (s: MapOverlay) => void;
  settings: Settings;
  busy: boolean;
  autoplayActive?: boolean;
  autoplayButton?: React.ReactNode;
  haltAI?: boolean;
  issue: (c: PlayerCommand15 | AdventureRunCommand15) => Promise<boolean>;
  work: (w: PlayerWork15) => Promise<PlayerWorkResult15>;
  councilOpen: boolean;
  onCouncilOpen: () => void;
  onCouncilClose: () => void;
  onToolkit?: () => void;
  save: () => void;
  open: (s: 'new' | 'load' | 'settings' | 'help' | 'menu') => void;
};
type Management =
  | 'finances'
  | 'taxation'
  | 'court'
  | 'characters'
  | 'agreements'
  | 'occupation'
  | 'policies'
  | 'vassals'
  | 'military';
const managementPages: [Management, string][] = [
  ['military', 'Armies'],
  ['finances', 'Treasury'],
  ['taxation', 'Tax Levels'],
  ['court', 'Court'],
  ['characters', 'Characters'],
  ['agreements', 'Trade & Guests'],
  ['occupation', 'Occupation'],
  ['policies', 'Management'],
  ['vassals', 'Vassals'],
];
export function SierraCampaign15(props: SierraProps15) {
  const { state: s, scenario: sc, overlays: b, pack, busy, issue } = props;
  const [opened, setPanel] = useState<'province' | 'stack' | 'action' | 'response' | 'muster' | 'management' | 'maintenance' | null>(
    null,
  );
  const [picking,setPicking] = useState(false);
  const pickButton = useRef<HTMLButtonElement>(null);
  const [management, setManagement] = useState<Management>('finances');
  const [maintenanceSection, setMaintenanceSection] = useState<'overview' | 'payroll'>('overview');
  const [kind, setKind] = useState<DevelopmentOrder15['kind']>('rule-province');
  const [roadPreview, setRoadPreview] = useState<RoadPreview15>([]);
  const [holding, setHolding] = useState<string>();
  const [incorporationTarget, setIncorporationTarget] = useState<string>();
  const [selectedArmy, setSelectedArmy] = useState<string>();
  const [landing,setLanding] = useState('');
  const [fastMarches, setFastMarches] = useState(false);
  const [movementNotice, setMovementNotice] = useState<string | null>(null);
  const [meetingId, setMeetingId] = useState<string>();
  const meeting = meetingId ? strategicArmy(s, meetingId) : undefined;
  const battles = useMemo(() => playerBattleReports15(s, sc), [s, sc]);
  const pendingBattles = useMemo(() => pendingBattleNotices15(s, sc), [s, sc]);
  const lastBattleId = battles.at(-1)?.id;
  const [seenBattle, setSeenBattle] = useState(lastBattleId);
  const unreadBattles = !props.autoplayActive && lastBattleId !== seenBattle
    ? battles.slice(battles.findIndex(r => r.id === seenBattle) + 1) : [];
  const reporting = unreadBattles.length > 0;
  const showCouncil = props.councilOpen && !props.autoplayActive && !reporting;
  useEffect(() => {
    if (props.autoplayActive) {
      setSeenBattle(lastBattleId);
      setMeetingId(undefined);
    }
  }, [props.autoplayActive, lastBattleId]);
  const latestMarch = s.courtActions15?.state.military?.reports
    .filter((r) => ['march', 'travel', 'withdraw'].includes(r.kind))
    .at(-1);
  const lastMilitary = useRef(latestMarch?.id);
  useEffect(() => {
    const r = latestMarch;
    if (!r || lastMilitary.current === r.id) return;
    lastMilitary.current = r.id;
    if (!playerControls(s, sc, r.realmId)) return;
    if (r.armyId && r.kind !== 'withdraw' && !props.autoplayActive) {
      const army = strategicArmy(s, r.armyId);
      if (army && (r.entries.some(e => e.code === 'army.engaged') || localArmies15(s, army).length))
        setMeetingId(army.id);
    }
    const cost = r.kind === 'march' && r.to
      ? ' ' + provinceName15(sc, r.to) + ' · ' + formatGold(r.gold) : '';
    setMovementNotice(
      `${realmName15(sc, r.realmId)}: Troops are on the march.${cost} ${r.entries
        .filter((e) => e.code.startsWith('battle.') || e.code === 'province.occupied' || e.code === 'army.engaged')
        .map((e) => militaryReportText15(e, sc))
        .join(' ')}`,
    );
    const timer = setTimeout(() => setMovementNotice(null), 3000);
    return () => clearTimeout(timer);
  }, [latestMarch?.id, sc]);
  const [officer, setOfficer] = useState<string>();
  const [candidate, setCandidate] = useState<string>();
  const [delegating, setDelegating] = useState(false);
  const [mapPick, setMapPick] = useState<{id: string}>();
  const [bulletins, setBulletins] = useState(false);
  const [confirmedId, setConfirmedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [autoNPC, setAutoNPC] = useState(true);
  const [characterInspection, setCharacterInspection] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [notice, setNotice] = useState<{ text: string; successorId?: string } | null>(null);
  const [adventureSites, setAdventureSites] = useState(false);
  const successionSeen = useRef('');
  useEffect(() => {
    const death=[...(s.courtActions15?.state.intelligence?.deaths ?? [])].reverse().find((d) =>
      d.realmId === s.playerRealm && d.successionVersion === 2 && d.successorId);
    if (death && death.id !== successionSeen.current && s.outcome === 'ongoing') {
      successionSeen.current=death.id;
      const name = (id: string) => campaignCharacter(sc, id, s)?.name ?? id;
      setNotice({
        successorId: death.successorId!,
        text: `${name(death.characterId)} has died. ${name(death.successorId!)} succeeds as regent. Your domain keeps its assets and commitments.`,
      });
    }
  }, [s.courtActions15?.state.intelligence?.deaths.length]);
  const [holdReview, setHoldReview] = useState(false);
  const [forecast, setForecast] = useState<PlayerWorkResult15['forecast']>();
  const [showUnits, setShowUnits] = useState(true);
  const [showHoldings, setShowHoldings] = useState(false);
  const [mapLabels, setMapLabels] = useState(props.settings.labels);
  const actingRealm = playerCommandRealm15(s, sc);
  const observed = useMemo(() => observedForces15(s, actingRealm), [s, actingRealm]);
  const realmMagic = useMemo(() => realmMagicView15(observed, sc, actingRealm), [observed, sc, actingRealm]);
  const display = props.settings.showAllUnits ? s : observed;
  const campaignDispatches = s.log.filter((e) => e.turn === s.turn && e.code.startsWith('event.') && playerControls(s, sc, e.realmId));
  const ruler = rulingRegent(sc, actingRealm, s)!;
  const realm = s.realms.find((r) => r.id === actingRealm)!;
  const definition = sc.realms.find((r) => r.id === actingRealm)!;
  const m = maintenanceBoundary15(s),
    p = s.courtActions15?.state;
  const adventures = !!p?.adventures && !p.adventuresDisabled;
  const maintenanceMode = s.seasonFlow?.phase === 'maintenance';
  const pending = p?.orders.find((o) => o.status === 'reserved' || o.status === 'committed');
  const declaredWar = p?.orders.filter((o) => o.status === 'completed' && o.order.kind === 'declare-war' && playerControls(s, sc, o.authorization.realmId)).at(-1);
  const heardWar = useRef(declaredWar?.id);
  useEffect(() => {
    if (!declaredWar || declaredWar.id === heardWar.current) return;
    heardWar.current = declaredWar.id;
    // ACTNMENU DoneDomainAction: original horn 8200, followed by charge 8080.
    // Presentation-only delay; saved completions never replay on load/inspection.
    const horn = originalAudio.recording('WAVE/8200.WAV', 'declare-war-horn');
    if (!horn) return;
    let charge: (() => void) | undefined;
    const timer = window.setTimeout(() => { charge = originalAudio.recording('WAVE00/8080.WAV', 'declare-war-charge'); }, 500);
    return () => { window.clearTimeout(timer); horn(); charge?.(); };
  }, [declaredWar?.id]);
  const responder = orderResponder15(pending);
  const current = s.domainTurn?.order[s.domainTurn.cursor];
  const foreignOrder = !!pending && !playerControls(s, sc, pending.authorization.realmId);
  const responseDue = !!responder && playerControls(s, sc, responder);
  const counter = pending?.bidding?.stage === 'counter';
  const decision = responseDue && (counter || pending?.bidding?.round)
    ? `${pending!.id}-${pending!.index}-${pending!.bidding!.round}-${pending!.bidding!.stage}-${responder}`
    : undefined;
  const heardBid = useRef(decision);
  useEffect(() => {
    if (counter && decision && decision !== heardBid.current && !props.autoplayActive)
      originalAudio.recording('WAVE/32362.WAV', 'regency-opposition');
    heardBid.current = decision;
  }, [decision, counter, props.autoplayActive]);
  // An incoming response ends with its decision. Diplomacy and title ceremonies
  // have dedicated result screens that stay open for inspection.
  let orderPanel: 'response' | 'action' | null = null;
  if (pending && pending.order.kind !== 'adventure-entrance' && (!foreignOrder || responseDue)) {
    const showResult = pending.order.kind === 'diplomacy' || isTitleOrder15(pending.order);
    orderPanel = foreignOrder && !showResult ? 'response' : 'action';
  }
  const responseOpen = orderPanel === 'response' && pending?.order.kind === kind;
  const panel = opened !== 'response' ? opened : responseOpen ? 'action' : null;
  useEffect(() => setPicking(false), [panel]);
  const foreignDevelopments = useMemo(() => {
    // A muster can create a separate hidden stack. Its receipt has no
    // deployment IDs with which to check who actually saw it.
    const known = new Map(observed.armies.map(a => [a.id, a]));
    const military = (p?.military?.reports ?? [])
      .filter((r) => {
        const army = r.armyId && known.get(r.armyId);
        return army && army.realmId === r.realmId && army.provinceId === r.to &&
          r.season === s.turn && !playerControls(s, sc, r.realmId) &&
          ['march', 'withdraw', 'besiege'].includes(r.kind);
      })
      .slice(-4)
      .map((r) => `${realmName15(sc, r.realmId)}: ${r.kind === 'besiege' ? 'Siege at' : 'Troops observed in'} ${provinceName15(sc, r.to!)}.`);
    const political = (p?.orders ?? [])
      .filter(
        (o) =>
          o.quote.seasonIndex === s.turn &&
          o.status === 'completed' &&
          !playerControls(s, sc, o.authorization.realmId) &&
          ['declare-war', 'diplomacy', 'investiture'].includes(o.order.kind),
      )
      .slice(-3)
      .map((o) => {
        const name = realmName15(sc, o.authorization.realmId);
        if (o.order.kind === 'declare-war')
          return `${name} declared war on ${realmName15(sc, o.order.targetRealmId)}.`;
        if (o.order.kind === 'diplomacy')
          return `${name}: ${o.order.treaty} proposal to ${realmName15(sc, o.order.targetRealmId)} ${o.results[0]?.success ? 'accepted' : 'rejected'}.`;
        return `${name}: Investiture ${o.results[0]?.success ? 'succeeded' : 'failed'}.`;
      });
    return [...political, ...military];
  }, [s, sc, p, observed.armies]);
  const suspended = !!(p?.military?.tactical?.pending || s.adventureRun15?.pending);
  const ownSlot =
    !suspended && s.seasonFlow?.phase === 'actions' && current === actingRealm && playerControls(s, sc, actingRealm) && !p?.awaitingMaintenance;
  const auth = playerAuthorization15(s, sc);
  const canMarch = ownSlot && !pending && !props.autoplayActive;
  useEffect(() => {
    if (!canMarch) setMeetingId(undefined);
  }, [canMarch]);
  const march = useMemo(() => panel === 'stack' && selectedArmy && showUnits
    ? mapMarch15(s, sc, actingRealm, selectedArmy, canMarch, display)
    : undefined, [s, sc, panel, selectedArmy, actingRealm, showUnits, canMarch, display]);
  const deselectStack = () => {
    setLanding('');
    setPanel(null);
    setSelectedArmy(undefined);
    setError('');
  };
  useEffect(() => {
    if (panel === 'stack' && (!march || props.councilOpen || props.editorOpen ||
        props.autoplayActive || suspended || holdReview || adventureSites || delegating))
      deselectStack();
  }, [panel, march, props.councilOpen, props.editorOpen, props.autoplayActive, suspended, holdReview, adventureSites, delegating]);
  const available = useMemo(
    () => (p ? actionOpportunitySummary15(s, sc, b, actingRealm, ruler.id) : null),
    [s, sc, b, ruler.id],
  );
  const remainingCourt = available?.courtSlots.length ?? 0;
  const courtOptions = useMemo(() => holdReview && remainingCourt
    ? courtOptions15(s, sc, b, auth) : [], [holdReview, remainingCourt, s, sc, b, actingRealm]);
  const managementProvinces = useMemo(() => {
    if (panel !== 'management') return [];
    if (management === 'characters') return sc.provinces;
    const eligible = new Set(s.provinces.filter(p => management === 'occupation'
      ? p.occupiedBy === actingRealm : p.owner === actingRealm).map(p => p.id));
    return sc.provinces.filter(p => eligible.has(p.id)).sort((a,b) => a.name.localeCompare(b.name));
  }, [s, sc, actingRealm, management, panel]);
  const seat = p?.courts.find(c => c.realmId === actingRealm)?.seat;
  const managementProvince = managementProvinces.find(p => p.id === props.selected)?.id ??
    managementProvinces.find(p => p.id === seat)?.id ?? managementProvinces[0]?.id ?? '';
  const launch = (next: DevelopmentOrder15['kind'], id?: string, lieutenant?: string) => {
    setPicking(false);
    setOfficer(lieutenant);
    setKind(next);
    setHolding(id);
    setError('');
    setPanel('action');
  };
  const launchPalace = (provinceId: string) => {
    props.onSelect(provinceId);
    launch('build-palace');
  };
  const palaceSites = useMemo(() => p && (panel === 'province' || (panel === 'management' && management === 'court'))
    ? palaceSites15(s, actingRealm) : [], [s, actingRealm, panel, management]);
  const canOrderPalace = (id: string) => ownSlot && !busy && !pending && palaceSites.some(site => site.id === id);
  const manage = (page: Management) => {
    setPicking(false);
    setManagement(page);
    setPanel('management');
    setError('');
  };
  const chooseAction = (a: SierraAction15, delegate?: string) => {
    setPicking(false);
    setError('');
    setDelegating(false);
    if (a.id === 'adventure') {
      if (adventures && !busy && !props.autoplayActive && !p?.military?.tactical?.pending) {
        setCandidate(delegate);
        setAdventureSites(true);
      }
      return;
    }
    if (a.id === 'muster') {
      setPanel('muster');
      setError('');
      return;
    }
    if (a.id === 'hold-action') {
      setHoldReview(true);
      return;
    }
    if (a.id === 'lieutenant-action') {
      setCandidate(undefined);
      setDelegating(true);
      return;
    }
    if (a.orders.length) {
      launch(a.orders[0], undefined, delegate);
    } else setNotice({ text: 'reason' in a && typeof a.reason === 'string' ? a.reason : 'This action is not available.' });
  };
  useEffect(() => {
    setForecast(undefined);
    setStopped(false);
  }, [s]);
  useEffect(() => {
    setMapLabels(props.settings.labels);
  }, [props.settings.labels]);
  useEffect(() => {
    if (props.autoplayActive) {
      setAdventureSites(false);
      setPanel(null);
      setHoldReview(false);
      setNotice(null);
      setConfirmedId(null);
      return;
    }
    if (pending && orderPanel) {
      if (foreignOrder) {
        setOfficer(undefined);
        setHolding(undefined);
        setError('');
      }
      setKind(pending.order.kind);
      setPanel(orderPanel);
    } else {
      setPanel((open) => {
        if (open === 'response') return null;
        if (p?.awaitingMaintenance && (open === 'action' || open === 'muster')) return null;
        return open;
      });
    }
  }, [pending?.id, pending?.index, responder, decision, orderPanel, p?.awaitingMaintenance, props.autoplayActive]);
  useEffect(() => {
    if (
      reporting || meeting || p?.military?.tactical?.pending || busy || props.autoplayActive || stopped || s.outcome !== 'ongoing' || props.councilOpen || props.editorOpen || characterInspection || adventureSites || delegating || bulletins || s.adventureRun15?.pending || !p || !s.playerManagement15
    ) return;
    let command: PlayerCommand15 | null = null;
    const continuation = !foreignOrder && confirmedOrderStep15(pending, confirmedId);
    if (continuation) {
      if (continuation.kind === 'respond' && pending)
        continuation.authorization = responseAuthorization15(s, sc, b, pending, continuation.authorization);
      command = { type: 'Court15', request: continuation };
    } else if (
      autoNPC && !props.haltAI && !((panel === 'action' || panel === 'muster') && !pending) && !holdReview &&
      s.seasonFlow?.phase === 'actions' && canAdvanceOther15(s, sc)
    )
      command = { type: 'AdvanceOther15' };
    if (!command) return;
    const timer = window.setTimeout(
      () =>
        void issue(command!).then((ok) => {
          if (!ok) {
            setStopped(true);
            setConfirmedId(null);
          }
        }),
      // No fixed pause: the worker computes off the main thread, so the map paints meanwhile.
      0,
    );
    return () => window.clearTimeout(timer);
  }, [s, busy, stopped, autoNPC, confirmedId, props.councilOpen, props.editorOpen, characterInspection, adventureSites, delegating, bulletins, panel, holdReview, props.autoplayActive, props.haltAI, reporting, meeting]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || s.adventureRun15?.pending || s.courtActions15?.state.military?.tactical?.pending || document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') {
        if (picking) {setPicking(false); pickButton.current?.focus({preventScroll:true});}
        else if (panel === 'stack') deselectStack();
        else setPanel(null);
        return;
      }
      if (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,dialog'))
        return;
      if (e.key.toLowerCase() === 'p') setPanel('province');
      if (e.key.toLowerCase() === 'r') manage('finances');
      if (e.key.toLowerCase() === 's' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (!busy) props.save();
      }
      if (e.key === 'F1') {
        e.preventDefault();
        props.open('help');
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [busy, props.save, props.open, s, picking, panel]);
  if (!s.playerManagement15)
    return (
      <div className="setup-screen">
        <h1>Birthright 1.5 saved campaign</h1>
        <p>
          This older foundation save has no player-flow activation. It is preserved for export;
          start a new Birthright 1.5 campaign to play.
        </p>
        <button onClick={() => props.open('load')}>Load / Export</button>
        <button onClick={() => props.open('new')}>New campaign</button>
      </div>
    );
  if (s.outcome !== 'ongoing') return <CampaignOutcome15 {...props} />;
  const delegates = delegating ? b.characters!.records.filter(c => c.id !== ruler.id)
    .map(c => ({ c, summary: actionOpportunitySummary15(s, sc, b, actingRealm, c.id) }))
    .filter(({summary}) => summary.actor.eligible) : [];
  const sailings = march && [...march.quotes.keys()].filter(id => charterBetween(sc,march.army.provinceId,id));
  const passage = march?.quotes.get(landing);
  const selectProvince = (id: string, onSite = false, confirmed = false) => {
    if (march) {
      if (busy) return;
      const quote = !onSite && canMarch && march.quotes.get(id);
      if (quote) {
        if (!confirmed && sailings?.includes(id)) {
          setLanding(id);
          setError('');
          return;
        }
        if (quote.problem) {
          setError(provinceName15(sc, id) + ' · ' + quote.problem);
          return;
        }
        setError('');
        void issue({
          type: 'Court15',
          request: {
            kind: 'military', authorization: auth,
            action: { kind: 'march', armyId: march.army.id, destination: id },
          },
        }).then((ok) => {
          if (!ok) return;
          setLanding('');
          props.onSelect(id);
          setPanel((current) => current === 'stack' ? null : current);
        });
        return;
      }
      deselectStack();
    }
    setPicking(false);
    if (panel === 'action' && !pending) {
      setError('');
      setMapPick({id});
    }
    if (panel !== 'action' || kind !== 'build-road') props.onSelect(id);
    if (panel !== 'muster' && panel !== 'action' && !(panel === 'management' && management === 'military'))
      setPanel('province');
  };
  const selectArmy = (id: string) => {
    const army = strategicArmy(display, id);
    if (!army) return;
    if (panel === 'action' || panel === 'muster') return selectProvince(army.provinceId);
    if (busy || props.autoplayActive || suspended) return;
    if (march?.army.id === id) return deselectStack();
    setError('');
    setLanding('');
    setSelectedArmy(id);
    props.onSelect(army.provinceId);
    if (panel !== 'management' || management !== 'military') setPanel('stack');
  };
  const orderProps = {...props, delegatedActor: officer, mapPick};
  const phase =
    s.seasonFlow?.phase === 'council'
      ? 'Council of advisors'
      : p?.awaitingMaintenance
        ? 'Realm Maintenance'
        : ownSlot
          ? 'Your domain action'
          : `${realmName15(sc, current ?? actingRealm)} is acting`;
  const attention =
    pending && orderPanel
      ? responseDue
        ? counter ? 'Roll pending · Your bid' : 'Your response is required'
        : pending.status === 'reserved'
          ? 'Confirm your order'
          : 'Your order is in progress'
      : p?.awaitingMaintenance && s.seasonFlow?.phase !== 'council'
        ? m?.stage === 'funding'
          ? 'Review your seasonal payments'
          : 'The season is ready for Maintenance'
        : null;
  const title =
    panel === 'action'
      ? actionForOrder15(pending?.order.kind ?? kind)?.label ?? orderName15(pending?.order.kind ?? kind)
      : panel === 'muster' ? 'Muster Troops'
      : panel === 'province'
        ? provinceName15(sc, props.selected)
        : panel === 'maintenance'
          ? maintenanceSection === 'payroll'
            ? 'Army Payroll'
            : 'Realm Maintenance'
          : 'Realm Management';
  const selectedProvince = s.provinces.find(p => p.id === props.selected)!;
  const localHoldings = s.holdings.filter((h) => h.provinceId === props.selected && !h.destroyed);
  return (
    <div
      className={`classic-game hd-strategy br15-game sierra15 ${maintenanceMode ? 'maintenance-active' : ''}`}
      style={strategicMaterials(pack)}
    >
      {reporting ? (
        <Modal title="Battle report" className="sierra-hold" style={strategicMaterials(pack)}
          onClose={() => setSeenBattle(lastBattleId)}>
          {unreadBattles.map(report => <BattleReport15 key={report.id} state={s} scenario={sc} report={report} />)}
          <button onClick={() => setSeenBattle(lastBattleId)}>Continue</button>
        </Modal>
      ) : p?.military?.tactical?.pending ? (
        <CampaignBattleDecision15 key={p.military.tactical.pending.fingerprint} {...props} />
      ) : meeting && canMarch && (
        <ArmyMeeting15 props={props} army={meeting} close={() => setMeetingId(undefined)}
          joined={id => { setMeetingId(undefined); setSelectedArmy(id); }} />
      )}
      <aside
        inert={suspended}
        className="classic-council br15-council sierra-council"
        aria-label="Domain actions and realm"
      >
        {bulletins && <Modal title="Dispatches" onClose={() => setBulletins(false)}>
          {pendingBattles.map(e => <p key={e.id}>
            {realmName15(sc, e.realmId)} entered {provinceName15(sc, e.provinceId)}. Battle pending at the end of round {e.round}.
          </p>)}
        {s.crowned && <details className="sierra-other-actions" aria-label="Imperial victory history">
          <summary>Emperor · Victory recorded</summary>
          {s.campaignOutcomes15?.results.filter((r) => r.kind === 'victory').map((r) => <p key={r.id}>
            {sc.regents?.find((c) => c.id === r.rulerId)?.name} · {realmName15(sc, r.realmId)} · Season {r.season}: {r.score.total} / {r.target} empire points.
          </p>)}
        </details>}
        {campaignDispatches.length > 0 && <details className="sierra-other-actions" aria-label="Campaign dispatches">
          <summary>Campaign dispatches ({campaignDispatches.length})</summary>
          {campaignDispatches.map((e, i) => <p key={i}>{logText(e, sc, pack.eventReports)}{' '}{campaignEventImpact15(e, sc)}</p>)}
          <p>These consequences are already applied. Review affected provinces and your seasonal budget; no separate event reply is required.</p>
        </details>}

          {foreignDevelopments.map((text,i) => <p key={i}>{text}</p>)}
        </Modal>}
        {maintenanceMode ? (
          <MaintenanceScreen15
            state={s}
            scenario={sc}
            pack={pack}
            selected={props.selected}
            onSelect={props.onSelect}
            onCouncil={props.onCouncilOpen}
            issue={issue}
            busy={busy}
          />
        ) : (
          <>
            <header className="sierra-identity">
              <h1>{definition.name}</h1>
              <CharacterPortrait pack={pack} state={s} character={ruler} className="br15-portrait" />
              <div>
                <strong>{ruler.name}</strong>
                <small>
                  Birthright 1.5 · {s.playerManagement15.mode}
                  {dmControls(s, actingRealm) ? ' · DM CONTROL' : ''}
                  {actingRealm !== s.playerRealm
                    ? ` · controlled vassal of ${realmName15(sc, s.playerRealm)}`
                    : ''}
                </small>
              </div>
              <div className="sierra-resources">
                <button
                  onClick={() => manage('finances')}
                  title="Open the treasury"
                  aria-label={`Treasury ${formatGold(realm.treasury)}`}
                >
                  <StrategicImage pack={pack} id="UI/GOLD03_A.PCX" />
                  <strong data-testid="treasury">{formatGold(realm.treasury)}</strong>
                </button>
                <button
                  onClick={() => manage('characters')}
                  title="Regency and bloodline"
                  aria-label={`Regency ${formatRegency(realm.regency)}`}
                >
                  <StrategicImage pack={pack} id="UI/CROWN_TL.PCX" />
                  <strong data-testid="regency">{formatRegency(realm.regency)}</strong>
                </button>
              </div>
            </header>
            <div className="sierra-turn" role="status">
              <strong>{phase}</strong>
              <span>
                {season(s.turn)}
                {actionRound(s) ? ` · Round ${actionRound(s)} / 3` : ''}
              </span>
              <span>
                <b>{realm.actions}</b> domain actions left
                {available ? ` · ${available.courtSlots.length} Court` : ''}
              </span>
            </div>
            <h2 className="sierra-caption">Select a Domain Action</h2>
            <nav className="sierra-actions" aria-label="Domain actions">
              {SIERRA_ACTIONS15.map((a) => (
                <button
                  key={a.id}
                  aria-pressed={a.id === 'muster' ? panel === 'muster' : a.id === 'adventure' ? adventureSites : a.id === 'lieutenant-action' ? delegating : panel === 'action' && actionForOrder15(kind)?.id === a.id}
                  disabled={busy || !p || !ownSlot || !!pending || (a.id === 'adventure' && !adventures)}
                  onClick={() => chooseAction(a)}
                  title={a.id === 'adventure' && !adventures ? 'Turn on Adventures in Options.' : pending ? 'Finish the pending order first.' : !ownSlot ? 'Wait for your action round.' : 'reason' in a ? a.reason : a.label}
                >
                  <SierraActionIcon pack={pack} index={a.icon} />
                  <span>{a.label}</span>
                </button>
              ))}
            </nav>
            {(s.crowned || campaignDispatches.length > 0 || foreignDevelopments.length > 0 || pendingBattles.length > 0) &&
              <button className="sierra-dispatch" onClick={()=>setBulletins(true)}>
                {pendingBattles.length ? `Battle pending · ${provinceName15(sc, pendingBattles[0]!.provinceId)}`
                  : `Dispatches · ${campaignDispatches.length + foreignDevelopments.length + Number(!!s.crowned)}`}
              </button>}
            <button
              className="sierra-finish"
              disabled={busy || !p || !ownSlot || !!pending}
              onClick={() => setHoldReview(true)}
            >
              {available?.standardAvailable ? 'Hold Action / Finish Round' : 'Finish Action'}
            </button>
          </>
        )}
      </aside>
      <section inert={suspended} className="classic-map-area" aria-label="Anuire map">
        <div className="hd-map-heading">
          <button className="hd-selected-name" onClick={() => setPanel('province')}>
            <strong>{provinceName15(sc, props.selected)}</strong>
            <span>
              Level {selectedProvince.level} · Source {sourcePotential(sc, props.selected, selectedProvince.level)} ·{' '}
              {realmName15(sc, selectedProvince.owner)}
            </span>
          </button>
          {!maintenanceMode && (<nav className="sierra-management" aria-label="Realm management">
              <button onClick={() => manage('military')} aria-label="Armies" title="Move troops and manage armies">Armies<small>{p?.military?.tactical?.enabled ? "Tactical" : "Auto"}</small></button>
              <button onClick={() => manage('taxation')}>Tax Levels</button>
              <button onClick={() => manage('occupation')}>Occupation</button>
              <button
                onClick={() => {
                  setMaintenanceSection('payroll');
                  setPanel('maintenance');
                }}
              >
                Payroll
              </button>
              <button
                onClick={() => {
                  setMaintenanceSection('overview');
                  setPanel('maintenance');
                }}
              >
                Maintenance
              </button>
              <button onClick={props.onCouncilOpen}>Realm Reports</button>
              <button onClick={() => manage('court')}>Court & Treasury</button>
            </nav>)}
        </div>
        <MapPanel
          realmMagic={realmMagic}
          observeOnly={props.autoplayActive}
          coveredByCouncil={showCouncil}
          busy={busy}
          onItemRequest={(request) => issue({type:'Court15',request})}
          state={display}
          viewerRealm={actingRealm}
          characterOverlays={b}
          onInspectionChange={setCharacterInspection}
          scenario={sc}
          original={pack}
          selected={props.selected}
          overlay={props.overlay}
          labels={mapLabels}
          showUnits={showUnits}
          animateMarches={!fastMarches}
          roadPreview={panel === 'action' && kind === 'build-road' ? roadPreview : undefined}
          onArmy={selectArmy}
          selectedStack={selectedArmy ?? ''}
          stackMenu={march && {
            march, error, onNext: selectArmy, onClose: deselectStack,
            destinations: !!sailings?.length && <div className="troop-charter">
              <select aria-label="Charter destination" value={landing} onChange={e=>{setLanding(e.target.value); setError('');}}>
                <option value="">Charter passage by sea</option>
                {sailings.map(id=><option key={id} value={id}>{provinceName15(sc,id)} · {march.quotes.get(id)?.price}</option>)}
              </select>
              {passage && (passage.problem ? <span>{passage.problem}</span> : <>
                <span>Troops and officers regroup until next season.</span>
                <button disabled={busy} onClick={()=>selectProvince(landing,false,true)}>Charter for {passage.price}</button>
              </>)}
            </div>,
            onMerge: !march.readOnly && march.local.some(a => a.id !== march.army.id && a.realmId === actingRealm)
              ? () => setMeetingId(march.army.id) : undefined,
            onOrders: maintenanceMode ? undefined : () => manage('military'),
          }}
          showHoldings={showHoldings}
          onSelect={selectProvince}
        />
        <button className="classic-game-menu" disabled={busy} onClick={() => props.open('menu')}>
          Menu
        </button>
        {!maintenanceMode && attention && pending?.order.kind !== 'adventure-entrance' && (
          <button
            className="sierra-attention"
            onClick={() => setPanel(orderPanel ?? 'maintenance')}
          >
            {attention} ›
          </button>
        )}
        {ownSlot && !pending && ((panel === 'action' && kind !== 'recruit-lieutenant') || panel === 'muster') &&
          <button ref={pickButton} className="sierra-pick" aria-pressed={picking} onClick={()=>setPicking(!picking)}>
            {picking ? 'Back to order' : 'Choose on map'}
          </button>}
        {!maintenanceMode && panel && panel !== 'stack' && (
          <section
            key={opened === 'response' ? `${pending?.id}-${pending?.index}-${responder}` : undefined}
            className={`classic-inspector br15-inspector${panel === 'muster' || panel === 'action' ? ' sierra-domain-action' : ''}${picking ? ' is-picking' : ''}`}
            aria-label={`${title} window`}
          >
            <header>
              <strong>{title}</strong>
              <button aria-label="Close window" onClick={() => setPanel(null)}>
                ×
              </button>
            </header>
            <div className="br15-panel-body">
              {error && <p role="alert">{error}</p>}
              {panel === 'action' && pending && decision ? (
                <RegencyBidding15 key={decision} {...orderProps} pending={pending} actingRealm={actingRealm}
                  onConfirmed={setConfirmedId} onError={setError} onClose={() => setPanel(null)} errorMessage={error} />
              ) : panel === 'muster' ? <Military15Panel {...props} actingRealm={actingRealm} musterOnly
                onClose={() => setPanel(null)} errorMessage={error} onError={setError}
                onInvest={() => launch('investiture')} onUnitInspectionChange={setCharacterInspection} /> : panel === 'action' &&
              p &&
              (pending?.order.kind === 'declare-war' || (!pending && kind === 'declare-war')) ? (
                <War15Panel
                  key={actingRealm + (officer ?? '')}
                  {...orderProps}
                  actingRealm={actingRealm}
                  onConfirmed={setConfirmedId}
                  onError={setError}
                  onClose={() => setPanel(null)}
                  errorMessage={error}
                  onUnitInspectionChange={setCharacterInspection}
                />
              ) : panel === 'action' &&
                p &&
                (pending?.order.kind === 'diplomacy' || (!pending && kind === 'diplomacy')) ? (
                <Diplomacy15Panel
                  key={'diplomacy' + (officer ?? '')}
                  {...orderProps}
                  actingRealm={actingRealm}
                  onVassals={() => manage('vassals')}
                  onConfirmed={setConfirmedId}
                  onError={setError}
                  onClose={() => {
                    setPanel(null);
                    if (pending) requestAnimationFrame(() => document.querySelector<HTMLElement>('.sierra-attention')?.focus());
                  }}
                  errorMessage={error}
                  onUnitInspectionChange={setCharacterInspection}
                />
              ) : panel === 'action' && espionageKinds15.includes(pending?.order.kind ?? kind) ? (
                <Espionage15Panel key={actingRealm + (officer ?? '')} {...orderProps} actingRealm={actingRealm}
                  initialKind={pending?.order.kind ?? kind}
                  onConfirmed={setConfirmedId} onError={setError} errorMessage={error}
                  onClose={() => setPanel(null)} onUnitInspectionChange={setCharacterInspection} />
              ) : panel === 'action' && ['forge-ley', 'trade-route', 'cast-realm'].includes(pending?.order.kind ?? kind) ? (
                (pending?.order.kind ?? kind) === 'cast-realm' ? <RealmSpell15Panel key={actingRealm + (officer ?? '')} {...orderProps} actingRealm={actingRealm}
                  onConfirmed={setConfirmedId} onError={setError} errorMessage={error}
                  onClose={() => setPanel(null)} onUnitInspectionChange={setCharacterInspection} />
                : (pending?.order.kind ?? kind) === 'forge-ley' ? <ForgeLeyLine15Panel key={actingRealm + (officer ?? '')} {...orderProps} actingRealm={actingRealm}
                  initialHolding={holding} onConfirmed={setConfirmedId} onError={setError} errorMessage={error}
                  onClose={() => setPanel(null)} />
                : <TradeRoute15Panel key={actingRealm + (officer ?? '')} {...orderProps} actingRealm={actingRealm}
                  initialHolding={holding} onConfirmed={setConfirmedId} onError={setError} errorMessage={error}
                  onClose={() => setPanel(null)} />
              ) : (
                panel === 'action' &&
                p &&
                ((pending && isTitleOrder15(pending.order)) ||
                (!pending && (kind === 'investiture' || kind === 'incorporate-domain')) ? (
                  <Title15Panel
                    key={actingRealm + (officer ?? '')}
                    {...orderProps}
                    actingRealm={actingRealm}
                    kind={
                      pending && isTitleOrder15(pending.order)
                        ? pending.order.kind
                        : (kind as 'investiture' | 'incorporate-domain')
                    }
                    targetRealmId={incorporationTarget}
                    onConfirmed={setConfirmedId}
                    onError={setError}
                    onClose={() => setPanel(null)}
                    errorMessage={error}
                    onUnitInspectionChange={setCharacterInspection}
                  />
                ) : (
                  <Orders15
                    key={actingRealm + (officer ?? '') + (actionForOrder15(kind)?.id ?? kind)}
                    {...orderProps}
                    actingRealm={actingRealm}
                    actionKind={kind}
                    onActionKind={setKind}
                    initialHolding={holding}
                    onConfirmed={setConfirmedId}
                    onError={setError}
                    onClose={() => setPanel(null)}
                    errorMessage={error}
                    onRoadPreview={setRoadPreview}
                  />
                ))
              )}
              {panel === 'province' && (
                <>
                  <label>
                    Province
                    <select value={props.selected} onChange={(e) => props.onSelect(e.target.value)}>
                      {sc.provinces.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Ruled by{' '}
                    {realmName15(sc, selectedProvince.owner)} ·
                    Loyalty {selectedProvince.loyalty}/4
                  </p>
                  <p className="sierra-fortifications">
                    <ProvinceFortifications state={s} scenario={sc} provinceId={props.selected} />
                    <ProvincePalaces15 state={s} scenario={sc} provinceId={props.selected} />
                    {realmMagic.descriptions.get(props.selected)?.map((text, i) =>
                      <span key={i}>{text}</span>)}
                  </p>
                  <div className="sierra-context-actions">
                    <button
                      disabled={!ownSlot || !!pending}
                      onClick={() => launch('rule-province')}
                    >
                      Rule Province
                    </button>
                    <button
                      disabled={!ownSlot || !!pending}
                      onClick={() => launch('create-holding')}
                    >
                      Create Holding
                    </button>
                    {!!palaceAt15(s, actingRealm, props.selected)?.level && (
                      <button disabled={!canOrderPalace(props.selected)} onClick={() => launchPalace(props.selected)}>
                        Upgrade Palace
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const local = strategicStacks(display).filter(a => a.provinceId === props.selected);
                        setSelectedArmy((local.find(a => a.realmId === actingRealm) ?? local[0])?.id ?? '');
                        manage('military');
                      }}
                    >
                      Manage Armies Here
                    </button>
                  </div>
                  <h3>Holdings</h3>
                  <table>
                    <thead>
                      <tr>
                        <th>Holding</th>
                        <th>Regent / domain</th>
                        <th>Orders</th>
                      </tr>
                    </thead>
                    <tbody>
                      {localHoldings.map((h) => (
                        <tr key={h.id}>
                          <td>
                            {h.type} {h.level}
                          </td>
                          <td>{realmName15(sc, h.realmId)}</td>
                          <td>
                            {h.realmId === actingRealm ? (
                              <>
                                <button
                                  disabled={!ownSlot || !!pending}
                                  onClick={() => launch('rule-holding', h.id)}
                                >
                                  Rule
                                </button>
                                {h.type === 'guild' && (
                                  <button
                                    disabled={!ownSlot || !!pending}
                                    onClick={() => launch('trade-route', h.id)}
                                  >
                                    Trade
                                  </button>
                                )}
                                {h.type === 'source' && (
                                  <button
                                    disabled={!ownSlot || !!pending}
                                    onClick={() => launch('forge-ley', h.id)}
                                  >
                                    Ley Line
                                  </button>
                                )}
                              </>
                            ) : (
                              <button
                                disabled={!ownSlot || !!pending}
                                onClick={() => {
                                  setHolding(h.id);
                                  launch('contest', h.id);
                                }}
                              >
                                Contest
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!localHoldings.length && <p>No surviving holdings here.</p>}
                  <h3>Characters and troops in view</h3>
                  {display.characters
                    ?.filter((c) => c.provinceId === props.selected)
                    .map((c) => (
                      <p key={c.id}>
                        {sc.regents?.find((r) => r.id === c.regentId)?.name ??
                          'Unidentified character'}{' '}
                        · {realmName15(sc, c.realmId)}
                      </p>
                    ))}
                  {display.armies
                    .filter((a) => a.provinceId === props.selected)
                    .flatMap((a) =>
                      a.units.map((u) => (
                        <p key={u.id}>
                          {assetName15(s, sc, u.id)} · {realmName15(sc, a.realmId)}
                        </p>
                      )),
                    )}
                </>
              )}
              {panel === 'management' && (
                <>
                  <nav className="sierra-page-tabs" aria-label="Management pages">
                    {managementPages.map(([id, label]) => (
                      <button
                        key={id}
                        aria-pressed={management === id}
                        onClick={() => setManagement(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </nav>
                  {['court', 'occupation', 'characters', 'agreements'].includes(management) && (
                    <label>
                      {management === 'occupation' ? 'Occupied province' : 'Selected province'}
                      <select
                        value={managementProvince}
                        disabled={!managementProvinces.length}
                        onChange={(e) => props.onSelect(e.target.value)}
                      >
                        {!managementProvinces.length && <option value="">{management === 'occupation' ? 'No occupied provinces' : 'No provinces owned'}</option>}
                        {managementProvinces.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {management === 'military' ? (
                    <>
                      <label>
                        <input
                          type="checkbox"
                          checked={fastMarches}
                          onChange={(e) => setFastMarches(e.target.checked)}
                        />
                        Fast movement presentation
                      </label>
                      <Military15Panel
                        key={actingRealm}
                        {...props}
                        onUnitInspectionChange={setCharacterInspection}
                        actingRealm={actingRealm}
                        initialArmy={selectedArmy}
                        onArmyChange={setSelectedArmy}
                        onInvest={() => launch('investiture')}
                        onError={setError}
                      />
                    </>
                  ) : management === 'vassals' ? (
                    <Vassals15Panel
                      {...props}
                      actingRealm={actingRealm}
                      onError={setError}
                      onIncorporate={(id) => {
                        setIncorporationTarget(id);
                        launch('incorporate-domain');
                      }}
                    />
                  ) : management === 'finances' ? (
                    <>
                      <h3>Treasury</h3>
                      <p>
                        {formatGold(realm.treasury)} · {formatRegency(realm.regency)}
                      </p>
                      <button
                        disabled={busy || !p}
                        onClick={() =>
                          void props
                            .work({ kind: 'forecast', state: s })
                            .then((r) => setForecast(r.forecast))
                            .catch((e) => setError(String(e.message)))
                        }
                      >
                        Review Seasonal Budget
                      </button>
                      {forecast && (
                        <>
                          <p>
                            Income {formatGold(forecast.income.ordinary)} · Expenses{' '}
                            {formatGold(forecast.expenses.payable)}
                          </p>
                          <p>
                            Conditional Source commerce:{' '}
                            {formatGold(forecast.conditional.virtualGuild)}
                          </p>
                          <table>
                            <tbody>
                              {forecast.lines.map((l) => (
                                <tr key={l.key}>
                                  <td>{streamName15(l.stream)}</td>
                                  <td>{l.amount === null ? 'Unknown' : formatGold(l.amount)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <details>
                            <summary>Budget qualifications</summary>
                            {forecast.diagnostics.map((d, i) => (
                              <p key={i}>{d.detail}</p>
                            ))}
                          </details>
                        </>
                      )}
                      <details>
                        <summary>Recent payments and collections</summary>
                        {s.regency15?.state.receipts
                          .filter((r) => r.realmId === actingRealm)
                          .slice(-30)
                          .map((r, i) => (
                            <p key={i}>
                              {streamName15(r.kind)}: paid {formatGold(r.goldDebit)} /{' '}
                              {r.rpDebit.toString()} RP; received {r.rpCredit.toString()} RP
                            </p>
                          ))}
                      </details>
                    </>
                  ) : management === 'taxation' ? (
                    <>
                      <h3>Tax Levels</h3>
                      <p>
                        Changing a tax policy requires a paid Decree. Exceptional Law Seizure is a
                        separate order against actual provincial receipts.
                      </p>
                      <button disabled={!ownSlot || !!pending} onClick={() => launch('tax-decree')}>
                        Issue Tax Decree
                      </button>
                      <button disabled={!ownSlot || !!pending} onClick={() => launch('seizure')}>
                        Seize Income
                      </button>
                    </>
                  ) : p ? (
                    <>
                      <Court15
                        key={actingRealm}
                        {...props}
                        actingRealm={actingRealm}
                        selected={managementProvince}
                        page={management}
                        canOrderPalace={canOrderPalace}
                        onUpgradePalace={launchPalace}
                        onError={setError}
                      />
                      {management === 'court' && (
                        <div className="sierra-context-actions">
                          <button
                            disabled={!ownSlot || !!pending}
                            onClick={() => launch('increase-court')}
                          >
                            Improve Court
                          </button>
                          {!palaceAt15(s, actingRealm, managementProvince) && (
                            <button disabled={!canOrderPalace(managementProvince)} onClick={() => launchPalace(managementProvince)}>
                              Build Palace
                            </button>
                          )}
                        </div>
                      )}
                      {management === 'policies' && (
                        <label>
                          <input
                            type="checkbox"
                            checked={autoNPC}
                            onChange={(e) => {
                              setAutoNPC(e.target.checked);
                              setStopped(false);
                            }}
                          />
                          Continue other rulers automatically
                        </label>
                      )}
                    </>
                  ) : (
                    <p>Complete the Council briefing before managing your realm.</p>
                  )}
                </>
              )}
              {panel === 'maintenance' && (
                <>
                  <nav className="sierra-page-tabs" aria-label="Maintenance pages">
                    <button
                      aria-pressed={maintenanceSection === 'overview'}
                      onClick={() => setMaintenanceSection('overview')}
                    >
                      Seasonal Budget
                    </button>
                    <button
                      aria-pressed={maintenanceSection === 'payroll'}
                      onClick={() => setMaintenanceSection('payroll')}
                    >
                      Army Payroll
                    </button>
                  </nav>
                  {p?.awaitingMaintenance && (!m || m.season !== s.turn) ? (
                    <>
                      <p>
                        The three action rounds are complete. Review and settle this season's income
                        and obligations.
                      </p>
                      <button
                        disabled={busy}
                        onClick={() => void issue({ type: 'BeginMaintenance15' })}
                      >
                        Begin Realm Maintenance
                      </button>
                    </>
                  ) : (
                    <Maintenance15Panel
                      realmId={actingRealm}
                      state={s}
                      scenario={sc}
                      issue={issue}
                      busy={busy}
                      section={maintenanceSection}
                    />
                  )}
                </>
              )}
            </div>
          </section>
        )}
      </section>
      <footer
        inert={suspended}
        className="classic-toolbar br15-toolbar sierra-map-controls"
        aria-label="Map and game controls"
      >
        <span title={props.settings.showAllUnits ? 'Developer option · Show all units' : undefined}>
          {props.settings.showAllUnits ? 'DEV' : 'Map'}
        </span>
        <button aria-pressed={showUnits} onClick={() => setShowUnits(!showUnits)}>
          Fighting Units
        </button>
        <button aria-pressed={showHoldings} onClick={() => setShowHoldings(!showHoldings)}>
          Holdings
        </button>
        <button aria-pressed={mapLabels} onClick={() => setMapLabels(!mapLabels)}>
          Names
        </button>
        <select
          aria-label="Map view"
          value={props.overlay}
          onChange={(e) => props.onOverlay(e.target.value as MapOverlay)}
        >
          <option value="political">Domains</option>
          <option value="military">Armies</option>
          <option value="economic">Economy</option>
          <option value="magical">Magic</option>
        </select>
        {movementNotice ? (
          <div className="sierra-march-status">
            <span role="status" title={movementNotice}>{movementNotice}</span>
            <button
              aria-label="Skip / Fast Forward"
              title="Skip this march and speed up subsequent marches"
              onClick={() => {
                setMovementNotice(null);
                setFastMarches(true);
              }}
            >
              Fast Forward
            </button>
          </div>
        ) : (
          <span className="sierra-map-status" role="status">
            {busy ? 'Carrying out orders…' : phase}
          </span>
        )}
        {props.autoplayButton}
        <button disabled={busy} onClick={props.save}>
          Save
        </button>
        <button disabled={busy} onClick={() => props.open('load')}>
          Load
        </button>
        <button onClick={() => props.open('settings')}>Options</button>
      </footer>
      {showCouncil && (
        <CouncilScreen
          pack={pack}
          state={observed}
          scenario={sc}
          courtRealmId={actingRealm}
          factionIndex={typeof definition.original?.index === 'number' ? definition.original.index : undefined}
          onToolkit={!busy ? props.onToolkit : undefined}
          onDone={() => {
            if (!busy || s.seasonFlow?.phase !== 'council') props.onCouncilClose();
          }}
        />
      )}
      {delegating && <Modal title="Lieutenant Action" onClose={() => setDelegating(false)} style={strategicMaterials(pack)} className="sierra-delegate" wide>
        <div className="sierra-linked-lists">
          {delegates.length ? <SierraChoiceList15 label="Lieutenants" value={candidate ?? ''} pageSize={4}
            choices={delegates.map(({c,summary}) => ({
              id:c.id, label:campaignCharacter(sc,c.id,s)?.name ?? c.name,
              detail:[sc.regents?.find(r=>r.id===c.id)?.classes?.map(cl=>cl.type+' '+cl.level).join(' / '),
                summary.personalAvailable ? 'Personal action available' : 'Personal action used'].filter(Boolean).join(' · ')
            }))} onChange={setCandidate} /> : <p>No serving lieutenant is available. Appoint one at Court or use Lieutenant to recruit.</p>}
          <div><h4>Choose an order</h4>
            <div className="sierra-actions">{delegatedActions15.map(a =>
              <button key={a.id} disabled={busy || (a.id === 'adventure' && !adventures) || !delegates.some(d=>d.c.id===candidate)}
                onClick={()=>chooseAction(a,candidate)}><SierraActionIcon pack={pack} index={a.icon}/>{a.label}</button>)}</div>
            <p>The selected officer’s abilities and remaining actions apply. Only the regent can authorize Investiture or recruit a lieutenant.</p>
          </div>
        </div>
        <button onClick={()=>setDelegating(false)}>Cancel</button>
      </Modal>}
      {adventureSites && adventures && !props.autoplayActive && !p?.military?.tactical?.pending && <Modal title="Campaign Adventure sites" wide className="adventure-sites-modal"
        style={strategicMaterials(pack)} onClose={() => setAdventureSites(false)}>
        <AdventureSites15 leaderId={candidate} state={s} scenario={sc} overlays={b} busy={busy} issue={props.issue} onOpen={props.onAdventureVisit ? () => { setAdventureSites(false); props.onAdventureVisit!(); } : undefined} />
        <button onClick={() => setAdventureSites(false)}>Return to Map</button>
      </Modal>}
      {notice && !props.autoplayActive && (
        <Modal
          title="Domain Action"
          onClose={() => setNotice(null)}
          style={strategicMaterials(pack)}
        >
          <div className="br15-person">
            {notice.successorId && (
              <CharacterPortrait
                pack={pack}
                state={s}
                character={campaignCharacter(sc, notice.successorId, s)}
                className="br15-portrait"
              />
            )}
            <p>{notice.text}</p>
          </div>
          <button onClick={() => setNotice(null)}>Return to Map</button>
        </Modal>
      )}
      {holdReview && !props.autoplayActive && (
        <Modal
          title="Finish Domain Action" className="sierra-hold"
          onClose={() => setHoldReview(false)}
          style={strategicMaterials(pack)}
        >
          <h3>{definition.name} · Round {actionRound(s)} of 3</h3>
          <p>{available?.standardAvailable
            ? 'Finish and give up your unused domain action? No GB or RP will be spent.'
            : 'Finish this round and let the next ruler act?'}</p>
          {remainingCourt ? <section className="sierra-court-options">
            <h4>{remainingCourt} Court {remainingCourt === 1 ? 'action' : 'actions'} will be lost this round</h4>
            {courtOptions.map(o => <p key={o.name}>
              <strong>{o.name}{o.cost && ' · ' + o.cost}</strong> — {o.reason || o.hint}
            </p>)}
            {available?.standardAvailable && <p><strong>Rule Several Holdings</strong> uses a domain action plus one Court action per additional province. Holdings must share a type and host realm.</p>}
            <p>Choose Keep Playing, open Court &amp; Treasury or Tax Levels and select Court under Opportunity.</p>
          </section> : <p>No Court actions left this round. A funded Court of level 3 or higher grants extra actions for Improve Court, Build Palace or Tax Decree.</p>}
          <button
            disabled={busy}
            onClick={() =>
              void issue({
                type: 'Court15',
                request: { kind: 'end-slot', authorization: auth },
              }).then((ok) => {
                if (ok) {
                  setHoldReview(false);
                  setPanel(null);
                }
              })
            }
          >
            Finish Action
          </button>
          <button onClick={() => setHoldReview(false)}>Keep Playing</button>
        </Modal>
      )}
    </div>
  );
}
