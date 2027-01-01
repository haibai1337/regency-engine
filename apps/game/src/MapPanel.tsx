import { CharacterDevelopment } from './CharacterDevelopment';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  rulingRegent,
  isBirthright15Campaign, playerAuthorization15,
  type CourtRequest15,
  type StoredCampaign,
  type Scenario,
  type CharacterOverlays35,
  strategicArmy,
  sourcePotential,
} from '../../../packages/core';
import type { MapOverlay, RoadPreview15 } from '../../../packages/rendering/types';
import type { RealmMagicView15 } from '../../../packages/rendering/realm-magic15';
import { WorldMap } from '../../../packages/rendering/world-map';
import { Icon } from '../../../packages/ui/Icon';
import { assetUrl, type OriginalAssets } from './original-assets';
import { magicShield15 } from './DiplomacyShield15';
import { CharacterStatus } from './CharacterStatus';
import { characterStatusModel, type CharacterStatusTarget } from './character-status-data';
import { CharacterInventory } from './CharacterInventory';
import { inventoryModel } from './inventory-data';
import { ArmyUnitInspection } from './ArmyUnitInspection';
import { MapStack15, placeStackMenu, type StackMenu15 } from './MapStack15';
import { palaceStatus15 } from './sierra-development15';

export function ProvincePalaces15({ state, scenario, provinceId }: {
  state: StoredCampaign;
  scenario: Scenario;
  provinceId: string;
}) {
  if (!isBirthright15Campaign(state)) return null;
  return <>{state.courtActions15?.state.palaces.filter(p => p.provinceId === provinceId).map(p => (
    <span key={p.id}>
      Palace · {palaceStatus15(p)} · {scenario.realms.find(r => r.id === p.realmId)?.name ?? p.realmId}
    </span>
  ))}</>;
}

/** Fortification ownership is independent of province sovereignty and occupation. */
export function ProvinceFortifications({ state, scenario, provinceId }: {
  state: StoredCampaign;
  scenario: Scenario;
  provinceId: string;
}) {
  const forts = state.fortifications?.filter(f =>
    f.provinceId === provinceId && (f.level > 0 || (f.constructionTarget ?? 0) > 0));
  if (!forts?.length) {
    const level = !state.fortifications && state.provinces.find(p => p.id === provinceId)?.fort;
    return <span>{level ? `Fortification · Level ${level}` : 'No fortifications'}</span>;
  }
  return <>{forts.map(f => (
    <span key={f.id}>
      {f.kind === 'wizard-tower' ? 'Wizard tower' : 'Castle'} · Level {f.level} ·{' '}
      {scenario.realms.find(r => r.id === f.realmId)?.name ?? f.realmId}
      {f.breached15 && ' · Breached'}
      {f.constructionTarget !== undefined && f.constructionTarget > f.level &&
        ` · Building level ${f.constructionTarget}`}
    </span>
  ))}</>;
}

export function MapPanel({
  state,
  scenario,
  selected,
  overlay,
  labels,
  showUnits,
  showHoldings,
  animateMarches,
  onArmy,
  selectedStack,
  stackMenu,
  onSelect,
  original,
  viewerRealm = state.playerRealm,
  characterOverlays,
  onInspectionChange,
  roadPreview,
  realmMagic,
  onItemRequest, busy,
  observeOnly = false,
  coveredByCouncil = false,
  mapControls,
  hideTooltip,
  children,
}: {
  state: StoredCampaign;
  scenario: Scenario;
  selected: string;
  overlay: MapOverlay;
  labels: boolean;
  showUnits?: boolean;
  showHoldings?: boolean;
  animateMarches?: boolean;
  onArmy?: (id: string) => void;
  selectedStack?: string;
  stackMenu?: StackMenu15;
  onSelect: (id: string, onSite?: boolean) => void;
  original: OriginalAssets;
  viewerRealm?: string;
  characterOverlays?: CharacterOverlays35;
  onInspectionChange?: (open: boolean) => void;
  roadPreview?: RoadPreview15;
  realmMagic?: RealmMagicView15;
  busy?: boolean;
  onItemRequest?: (request: CourtRequest15) => Promise<boolean>;
  observeOnly?: boolean;
  coveredByCouncil?: boolean;
  mapControls?: ReactNode;
  hideTooltip?: boolean;
  children?: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const roster = useRef<HTMLElement>(null);
  const renderer = useRef<WorldMap | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [hover, setHover] = useState<string | null>(null);
  const [presentation, setPresentation] = useState<'relief' | 'original'>('relief');
  const [realmTint, setRealmTint] = useState(false);
  const [statusTarget, setStatusTarget] = useState<CharacterStatusTarget | null>(null);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [armyInspection, setArmyInspection] = useState<{ armyId: string; unitId?: string } | null>(null);
  const observing = useRef(observeOnly);
  observing.current = observeOnly;
  useEffect(() => {
    if (observeOnly) { setStatusTarget(null); setArmyInspection(null); setInventoryOpen(false); }
  }, [observeOnly]);
  const inspectionFocus = useRef<HTMLElement | null>(null);
  const inspect = (target: CharacterStatusTarget) => {
    if (observing.current) return;
    inspectionFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setInventoryOpen(false);
    setArmyInspection(null);
    setStatusTarget(target);
  };
  const inventory =
    inventoryOpen && statusTarget
      ? inventoryModel(scenario, state, viewerRealm, statusTarget, characterOverlays)
      : null;
  const status = statusTarget
    ? characterStatusModel(scenario, state, viewerRealm, statusTarget, characterOverlays)
    : null;
  const ruler = rulingRegent(scenario, viewerRealm, state);
  const rulerStatus = ruler
    ? characterStatusModel(scenario, state, viewerRealm, { regentId: ruler.id }, characterOverlays)
    : null;
  const inspectionOpen = !!status || !!armyInspection;
  useEffect(() => {
    onInspectionChange?.(inspectionOpen);
    if (!inspectionOpen) {
      inspectionFocus.current?.focus();
      inspectionFocus.current = null;
    }
    return () => onInspectionChange?.(false);
  }, [inspectionOpen, onInspectionChange]);
  const select = useRef(onSelect);
  const latestState = useRef(state);
  latestState.current = state;
  const armySelect = useRef(onArmy);
  armySelect.current = onArmy;
  select.current = onSelect;
  // First-time Pixi setup can block several seconds of the advisor introductions.
  // Start on first reveal and keep this renderer (including the camera) on later visits.
  const [revealed, setRevealed] = useState(!coveredByCouncil);
  useEffect(() => {
    if (!coveredByCouncil) setRevealed(true);
  }, [coveredByCouncil]);
  useEffect(() => {
    if (!revealed || !host.current) return;
    setReady(false);
    setError('');
    let anchor: Parameters<typeof placeStackMenu> | undefined;
    const resizeRoster = new ResizeObserver(() => {
      if (anchor && anchor[0].isConnected) placeStackMenu(...anchor);
    });
    const map = new WorldMap(host.current, scenario, {
      magicShield: (id) => magicShield15(original, scenario, id),
      inspectCharacter: (deploymentId) => inspect({ deploymentId }),
      inspectArmy: (armyId) => {
        if (observing.current) return;
        inspectionFocus.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setStatusTarget(null);
        setArmyInspection({ armyId });
      },
      stackAnchor: (x, y, destinations) => {
        if (!roster.current || !host.current) return;
        if (anchor?.[0] !== roster.current) {
          resizeRoster.disconnect();
          resizeRoster.observe(roster.current);
        }
        anchor = [roster.current, host.current, x, y, destinations];
        placeStackMenu(...anchor);
      },
      selectArmy: (id) => {
        if (armySelect.current) armySelect.current(id);
        else {
          const army = strategicArmy(latestState.current, id);
          if (army) select.current(army.provinceId);
        }
      },
      select: (id, onSite) => select.current(id, onSite),
      hover: setHover,
      ready: () => setReady(true),
      error: setError,
    });
    map.setOriginalArt({
      map: assetUrl(original, 'MAP/LGMAP.PCX'),
      images: Object.fromEntries(
        Object.entries(original.assets)
          .filter(([id]) => id.startsWith('UI/'))
          .map(([id]) => [id, assetUrl(original, id)!]),
      ),
      icons: original.mapIcons,
      troopIcons: original.troopIcons,
    });
    renderer.current = map;
    void map.init();
    return () => {
      resizeRoster.disconnect();
      map.destroy();
      renderer.current = null;
    };
  }, [scenario, original, revealed]);
  useEffect(() => {
    const canvas = host.current;
    const report = realmMagic && canvas?.closest('.classic-map-area')
      ?.querySelector('.sierra-domain-action:not(.is-picking):has(.sierra-realm-spell)');
    let magicViewportWidth: number | undefined;
    if (canvas && report) {
      const box = canvas.getBoundingClientRect();
      const free = report.getBoundingClientRect().left - box.left;
      if (box.width > 0) magicViewportWidth = Math.max(100, free * canvas.clientWidth / box.width);
    }
    renderer.current?.update(state, {
      realmMagic,
      magicCovered: coveredByCouncil,
      magicViewportWidth,
      observeOnly,
      selected,
      selectedStack,
      marchTargets: stackMenu?.march.targets,
      overlay,
      labels,
      showUnits,
      showHoldings,
      animateMarches,
      presentation,
      realmTint,
      roadPreview,
    });
  }, [
    state,
    selected,
    selectedStack,
    stackMenu?.march.targets,
    overlay,
    labels,
    showUnits,
    showHoldings,
    animateMarches,
    observeOnly, // Reserve or release the Autoplay panel before the next order.
    revealed,
    ready,
    presentation,
    realmTint,
    roadPreview,
    realmMagic,
    coveredByCouncil,
  ]);
  const hoverDef = scenario.provinces.find((p) => p.id === hover);
  const marchQuote = hover && stackMenu?.march.quotes.get(hover);
  useEffect(() => {
    const proposal = roadPreview?.find((edge) => edge.status === 'proposed');
    if (ready && proposal) renderer.current?.focus(proposal.from);
  }, [roadPreview, ready]);
  const hoverState = state.provinces.find((p) => p.id === hover);
  const hoverUnits = new Map<string, number>();
  let hoverTroops = 0;
  for (const army of state.armies) {
    if (army.provinceId !== hover || !army.units.length) continue;
    hoverTroops += army.units.length;
    hoverUnits.set(army.realmId, (hoverUnits.get(army.realmId) ?? 0) + army.units.length);
  }
  const hoverForces = [...hoverUnits].map(([id, count]) => {
    const name = scenario.realms.find(r => r.id === id)?.name ?? id;
    return hoverUnits.size === 1 ? name : `${name}: ${count}`;
  });
  return (
    <div className="map-wrap" data-relief-magic={realmMagic && presentation === 'relief' ? 'on' : undefined}>
      <div className="map-canvas" ref={host} data-testid="strategic-map" />
      <div className="map-presentation" role="group" aria-label="Map illustration">
        <button
          aria-pressed={presentation === 'relief'}
          onClick={() => setPresentation('relief')}
          title="Layered illustrated terrain"
        >
          Relief
        </button>
        <button
          aria-pressed={presentation === 'original'}
          onClick={() => setPresentation('original')}
          title="Compare the original map at the same coordinates"
        >
          Original
        </button>
        <button
          aria-pressed={realmTint}
          onClick={() => setRealmTint(!realmTint)}
          title="Show restrained realm ownership colors"
        >
          Realm tint
        </button>
        {mapControls}
      </div>
      {!ready && !error && (
        <div className="map-loading" role="status">
          Preparing the Anuire landscape…
        </div>
      )}
      {stackMenu && (
        <MapStack15 menu={stackMenu} anchor={roster} state={state} scenario={scenario} pack={original}
          busy={busy} onCharacter={(deploymentId) => inspect({ deploymentId })}
          onUnit={(unitId) => {
            inspectionFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
            setArmyInspection({ armyId: stackMenu.march.army.id, unitId });
          }} />
      )}
      {children}
      {!hideTooltip && !inspectionOpen && hoverDef && (
        <div className="map-tooltip" role="tooltip">
          <strong>{hoverDef.name}</strong>
          {marchQuote && <b className={marchQuote.problem ? 'march-blocked' : 'march-price'}>
            {marchQuote.problem ?? 'March here · ' + marchQuote.price}
          </b>}
          <span>
            {hoverDef.terrain} · Level {hoverState?.level}
            {hoverState && !isBirthright15Campaign(state) && ` · Source ${sourcePotential(scenario, hoverDef.id, hoverState.level)}`} ·{' '}
            {scenario.realms.find((r) => r.id === hoverState?.owner)?.name}
          </span>
          <ProvinceFortifications state={state} scenario={scenario} provinceId={hoverDef.id} />
          <ProvincePalaces15 state={state} scenario={scenario} provinceId={hoverDef.id} />
          {presentation === 'relief' && realmMagic?.descriptions.get(hoverDef.id)?.map((text, i) =>
            <span key={i}>{text}</span>)}
          <span>{hoverTroops === 1 ? '1 unit' : `${hoverTroops} units`}
            {isBirthright15Campaign(state) && ' in view'}
            {!!hoverForces.length && ` · ${hoverForces.join(' · ')}`}
          </span>
          {!!hoverState?.occupiedBy && (
            <span>
              Occupied by {scenario.realms.find((r) => r.id === hoverState.occupiedBy)?.name}
            </span>
          )}
          {hoverState?.loyalty === 0 && <span>Rebellion</span>}
          {hoverState?.contested && <span>Contested control</span>}
        </div>
      )}
      <div className="map-tools">
        {rulerStatus && (
          <button
            aria-label="Inspect your regent"
            disabled={observeOnly}
            title={`Character Status: ${rulerStatus.name} · right-click a map character to inspect`}
            onClick={() => inspect({ regentId: rulerStatus.id })}
          >
            <Icon name="crown" />
          </button>
        )}
        <button
          disabled={!ready}
          aria-label="Zoom in"
          title="Zoom in · scroll up"
          onClick={() => renderer.current?.zoom(1.25)}
        >
          <Icon name="plus" />
        </button>
        <button
          disabled={!ready}
          aria-label="Zoom out"
          title="Zoom out · scroll down"
          onClick={() => renderer.current?.zoom(0.8)}
        >
          <Icon name="minus" />
        </button>
        <button
          disabled={!ready}
          aria-label="Fit map"
          title="Show the whole Anuire map"
          onClick={() => renderer.current?.fit()}
        >
          <Icon name="map" />
        </button>
        <button
          aria-label="Focus selected province"
          title="Center and zoom on the selected province"
          disabled={!ready}
          onClick={() => renderer.current?.focus(selected)}
        >
          <Icon name="castle" />
        </button>
      </div>
      <div className="map-hint">
        SCROLL TO ZOOM <span>·</span> DRAG TO EXPLORE
      </div>
      {error && (
        <div className="map-error" role="alert">
          <strong>Map renderer unavailable</strong>
          <p>{error}</p>
          <p>The province list and campaign controls remain available.</p>
        </div>
      )}
      {armyInspection && (
        <ArmyUnitInspection
          state={state}
          scenario={scenario}
          armyId={armyInspection.armyId}
          unitId={armyInspection.unitId}
          pack={original}
          presentation={presentation}
          onCharacter={(deploymentId) => inspect({ deploymentId })}
          onClose={() => setArmyInspection(null)}
        />
      )}
      {inventory ? (
        <CharacterInventory
          key={inventory.id}
          model={inventory}
          development={<CharacterDevelopment state={state} scenario={scenario} id={inventory.id} realm={viewerRealm} overlays={characterOverlays} busy={busy} send={onItemRequest} book/>}
          pack={original}
          busy={busy}
          onItemOperation={onItemRequest && isBirthright15Campaign(state) ? (instanceId,operation) => onItemRequest({
            kind:'strategic-item', instanceId, operation,
            authorization:playerAuthorization15(state,scenario,inventory.id,viewerRealm),
          }) : undefined}
          onStatus={() => setInventoryOpen(false)}
          onClose={() => setStatusTarget(null)}
        />
      ) : (
        status && (
          <CharacterStatus
            key={status.id}
            model={status}
            development={status.own&&status.progression?<CharacterDevelopment state={state} scenario={scenario} id={status.id} realm={viewerRealm} overlays={characterOverlays} busy={busy} send={onItemRequest}/>:undefined}
            pack={original}
            onClose={() => setStatusTarget(null)}
            onInventory={() => {
              if (status.own && status.inventory.permitted) setInventoryOpen(true);
            }}
          />
        )
      )}
    </div>
  );
}
