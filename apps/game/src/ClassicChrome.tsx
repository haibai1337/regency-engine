import { useEffect, useState } from 'react';
import {
  rulingRegent,
  forecast,
  legacyLogLength,
  sourcePotential,
  legacyHistoryLength,
  strategicArmy,
  playerControls,
  type Campaign,
  type Command,
  type Scenario,
} from '../../../packages/core';
import { actionRound, playerJournal, season, signed } from '../../../packages/ui/strings';
import { assetUrl, type OriginalAssets } from './original-assets';
import { LegacyMap } from './LegacyMap';
import { LegacySeason } from './LegacySeason';
import { DiplomacyShield15 } from './DiplomacyShield15';
import { legacyActions, legacyLine, orderReceipt, type Receipt } from './legacy-orders';
import './legacy-game.css';
import { Sidebar, type Panel } from './Sidebar';
import { CouncilScreen } from './CouncilScreen';
import { MaintenanceScreen } from './MaintenanceScreen';
import type { MapOverlay } from '../../../packages/rendering/types';
import type { Settings } from './storage';
import { SierraActionIcon, StrategicImage, strategicMaterials } from './StrategicArt';
import { CharacterPortrait } from './CharacterPortrait';
import { loadStatusArt, statusTextWidth, type StatusArt } from './character-status-art';
import { SierraText } from './SierraText';

export function OriginalImage({
  pack,
  id,
  alt = '',
  className = '',
}: {
  pack: OriginalAssets;
  id: string;
  alt?: string;
  className?: string;
}) {
  const asset = pack.assets[id],
    src = assetUrl(pack, id);
  return src ? (
    <img
      className={className}
      src={src}
      alt={alt}
      width={asset?.width}
      height={asset?.height}
      draggable={false}
    />
  ) : null;
}
export function ClassicMainMenu({
  pack,
  inGame = false,
  onAction,
}: {
  pack: OriginalAssets;
  inGame?: boolean;
  onAction: (
    action: 'return' | 'new' | 'load' | 'save' | 'settings' | 'help' | 'quit' | 'editor',
  ) => void;
}) {
  const rows = [
    { action: 'return', text: 'Return to Game', label: 'Return to game', disabled: !inGame },
    { action: 'new', text: 'Begin New Game', label: 'New game' },
    { action: 'load', text: 'Load Saved Game', label: 'Load game' },
    { action: 'save', text: 'Save Current Game', label: 'Save game', disabled: !inGame },
    { action: 'settings', text: 'Options', label: 'Settings' },
    {
      action: inGame ? 'editor' : null,
      text: inGame ? 'Character Editor' : 'Multiplayer',
      label: inGame ? 'Character Editor' : 'Multiplayer unavailable',
      disabled: !inGame,
    },
    { action: 'help', text: 'Help (F1)', label: 'How to play' },
    {
      action: 'quit',
      text: inGame ? 'Main Menu' : 'About',
      label: inGame ? 'Main menu' : 'About this campaign',
    },
  ] as const;
  return (
    <main
      className={`classic-main-menu ${inGame ? 'in-game-menu' : ''}`}
      aria-label="Birthright main menu"
    >
      <div className="classic-menu-shield">
        <OriginalImage pack={pack} id="UI/MAINPANL.PCX" className="classic-menu-panel" />
        <img
          className="classic-menu-logo"
          src="/art/branding/birthright-logo-hd.png"
          alt="Birthright: The Gorgon's Alliance"
          width={1377}
          height={768}
          draggable={false}
        />
        <nav aria-label="Main menu">
          {rows.map((r, i) => (
            <button
              key={i}
              aria-label={r.label}
              disabled={'disabled' in r ? r.disabled : false}
              style={{
                top: `${((242 + i * 26.1) / 480) * 100}%`,
                left: `${([64, 66, 67, 71, 79, 92, 112, 141][i]! / 420) * 100}%`,
                width: `${([292, 290, 288, 280, 264, 238, 198, 140][i]! / 420) * 100}%`,
              }}
              onClick={() => r.action && onAction(r.action)}
            >
              {r.text}
            </button>
          ))}
        </nav>
      </div>
      <p className="classic-build-label">BIRTHRIGHT HD · ANUIRE</p>
      {import.meta.env.MODE === 'engine' && window.regency && !inGame && (
        <div className="desktop-controls">
          <button onClick={() => window.regency?.fullscreen()} title="Alt+Enter">
            Toggle fullscreen
          </button>
          <button onClick={() => window.regency?.repair()}>Repair game files</button>
          <button onClick={() => window.regency?.exit()}>Exit</button>
        </div>
      )}
    </main>
  );
}
interface Props {
  observeOnly?: boolean;
  autoplayButton?: React.ReactNode;
  endingSeason: boolean;
  pack: OriginalAssets;
  state: Campaign;
  scenario: Scenario;
  selected: string;
  panel: Panel;
  overlay: MapOverlay;
  settings: Settings;
  onSelect: (id: string) => void;
  onPanel: (panel: Panel) => void;
  onOverlay: (overlay: MapOverlay) => void;
  councilOpen: boolean;
  onCouncilOpen: () => void;
  onCouncilClose: () => void;
  onToolkit?: () => void;
  homeRealm: string;
  issue: (command: Command, report?: (next: Campaign) => void) => void;
  save: () => void;
  open: (dialog: 'new' | 'load' | 'settings' | 'help' | 'menu') => void;
  mainMenu: () => void;
}
function RealmTitle({ name }: { name: string }) {
  const [art, setArt] = useState<StatusArt>();
  useEffect(() => {
    let active = true;
    void loadStatusArt()
      .then((loaded) => {
        if (active) setArt(loaded);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  const font = art?.fonts.get(13);
  if (!art || !font || [...name].some((c) => !font.glyphs.has(c.codePointAt(0)!)))
    return <span>{name}</span>;
  const width = statusTextWidth(art, name, 13);
  if (width > 230) return <span>{name}</span>;
  return (
    <span className="legacy-realm-title" style={{ width }}>
      <SierraText
        art={art}
        text={name}
        selector={13}
        native
        x={0}
        y={0}
        spaceWidth={width}
        spaceHeight={font.height}
      />
    </span>
  );
}

export function ClassicCampaign({
  pack,
  state,
  scenario,
  selected,
  panel,
  overlay,
  settings,
  onSelect,
  onPanel,
  onOverlay,
  councilOpen,
  onCouncilOpen,
  onCouncilClose,
  onToolkit,
  issue,
  save,
  open,
  mainMenu,
  homeRealm,
  observeOnly,
  autoplayButton,
  endingSeason,
}: Props) {
  const [inspecting, setInspecting] = useState(false);
  const [previous, setPrevious] = useState<Panel>();
  const [armyId, setArmyId] = useState<string>();
  const [picking, setPicking] = useState(false);
  const [mode, setMode] = useState<'hold' | 'end' | 'reaction'>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [march, setMarch] = useState('');
  const pending = state.pendingDomainAction;
  const phase = state.seasonFlow?.phase ?? 'actions';
  const maintenanceMode = phase === 'maintenance';
  const active = state.playerRealm;
  const definition = scenario.realms.find((r) => r.id === active)!;
  const ruler = rulingRegent(scenario, active, state)!;
  const realm = state.realms.find((r) => r.id === active)!;
  const income = forecast(state, scenario, active);
  const province = state.provinces.find((p) => p.id === selected)!;
  const place = scenario.provinces.find((p) => p.id === selected)!;
  const latest = playerJournal(state).at(-1);
  const petition = state.pendingEvents.find((e) => e.realmId === active);
  const waiting = state.domainTurn && state.domainTurn.order[state.domainTurn.cursor] !== active;
  const controlled = playerControls({ ...state, playerRealm: homeRealm }, scenario, active);
  const reason =
    observeOnly || !controlled
      ? 'Take control to give orders.'
      : pending
        ? 'Answer the regency dispute first.'
        : state.outcome !== 'ongoing'
          ? 'The campaign has ended.'
          : waiting || phase !== 'actions'
            ? 'Wait for your action round.'
            : '';
  const count = legacyHistoryLength(state);

  function close() {
    setInspecting(false);
    setPicking(false);
    setPrevious(undefined);
    setReceipt(undefined);
  }
  function show(id: Panel, from?: Panel, army?: string) {
    setPrevious(from);
    setReceipt(undefined);
    setArmyId(army);
    setPicking(false);
    if (id === 'hold') {
      setMode('hold');
      return;
    }
    onPanel(id);
    setInspecting(true);
  }
  function select(id: string) {
    onSelect(id);
    setPicking(false);
  }
  function respond() {
    close();
    setMode('reaction');
  }
  function reports() {
    if (observeOnly || endingSeason) return;
    if (receipt) close();
    onCouncilOpen();
  }
  function submit(command: Command, label: string) {
    if (observeOnly || endingSeason || !controlled) return;
    issue(command, (next) => {
      const result = orderReceipt(state, next, scenario, command, label);
      setReceipt(result);
      setPrevious(undefined);
      setInspecting(false);
      if ('armyId' in command) {
        const army = strategicArmy(next, command.armyId);
        setArmyId(army?.id);
        if (army) select(army.provinceId);
      }
      if (command.type === 'MoveArmy') setMarch(label + ' · ' + result.cost.gold + ' GB');
    });
  }
  useEffect(() => {
    setPicking(false);
    setInspecting(false);
    if (observeOnly) setReceipt(undefined);
    setPrevious(undefined);
    setMode(undefined);
  }, [active, phase, observeOnly]);
  useEffect(() => {
    if (pending && !observeOnly && !receipt) {
      setInspecting(false);
      setPicking(false);
      setMode('reaction');
      onSelect(pending.checks[pending.index]!.provinceId);
    }
  }, [pending, observeOnly, receipt, onSelect]);
  useEffect(() => {
    if (!march) return;
    const t = setTimeout(() => setMarch(''), 5500);
    return () => clearTimeout(t);
  }, [march]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        councilOpen ||
        document.querySelector('dialog[open],.in-game-menu')
      )
        return;
      const k = event.key.toLowerCase();
      if (k === 'f1' || (k === 's' && (event.ctrlKey || event.metaKey))) {
        event.preventDefault();
        if (!endingSeason && !observeOnly) k === 'f1' ? open('help') : save();
        return;
      }
      if (endingSeason || observeOnly || mode || event.ctrlKey || event.metaKey || event.altKey)
        return;
      if (k === 'escape' && picking) {
        setPicking(false);
        return;
      }
      if (
        phase !== 'actions' ||
        (event.target instanceof HTMLElement && event.target.closest('input,select,textarea'))
      )
        return;
      if (k === 'p') show('province');
      if (k === 'r') show('treasury');
      if (k === 'm' && !reason) show('military');
      if (k === 'd' && !reason) show('diplomacy');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const primary = !maintenanceMode && phase === 'actions';
  const showWindow = !!receipt || inspecting;
  const showCouncil = councilOpen && !receipt;
  return (
    <div
      className={
        'classic-game hd-strategy legacy-game ' +
        (maintenanceMode ? 'maintenance-active' : 'br15-game sierra15')
      }
      style={strategicMaterials(pack)}
      data-testid="classic-layout"
      inert={endingSeason}
      aria-busy={endingSeason}
    >
      <aside
        inert={observeOnly || (!controlled && maintenanceMode)}
        className={'classic-council ' + (maintenanceMode ? '' : 'br15-council sierra-council')}
        aria-label="Regent and domain actions"
      >
        {maintenanceMode ? (
          <MaintenanceScreen
            pack={pack}
            state={state}
            scenario={scenario}
            selected={selected}
            onSelect={select}
            onCouncil={reports}
            issue={issue}
          />
        ) : (
          <>
            <header className="sierra-identity">
              <h1 aria-label={definition.name}>
                <DiplomacyShield15
                  pack={pack}
                  index={
                    typeof definition.original?.index === 'number'
                      ? definition.original.index
                      : undefined
                  }
                />
                <RealmTitle name={definition.name} />
              </h1>
              <CharacterPortrait
                pack={pack}
                state={state}
                character={ruler}
                className="br15-portrait"
              />
              <div>
                <strong>{ruler.name}</strong>
                {active !== homeRealm ? (
                  <small data-testid="vassal-command">Commanding {definition.name}</small>
                ) : (
                  <small>Legacy · {state.ruleset === 'CLASSIC' ? 'Classic' : 'Enhanced'}</small>
                )}
              </div>
              <div className="sierra-resources">
                <button
                  onClick={() => show('treasury')}
                  title="Treasury and accounts"
                  aria-label="Treasury"
                >
                  <StrategicImage pack={pack} id="UI/GOLD03_A.PCX" />
                  <strong data-testid="treasury">{realm.treasury} GB</strong>
                </button>
                <button
                  onClick={() => show('realm')}
                  title="Regent and bloodline"
                  aria-label="Regency"
                >
                  <StrategicImage pack={pack} id="UI/CROWN_TL.PCX" />
                  <strong data-testid="regency">{realm.regency} RP</strong>
                </button>
              </div>
            </header>
            <div className="sierra-turn" role="status">
              <span>
                Forecast · {signed(Number(income.net.toFixed(2)))} GB · +{income.regency} RP
              </span>
              <strong data-testid="legacy-turn">
                Turn {state.turn} · Round {actionRound(state) ?? '—'} / 3
              </strong>
              <span>
                {season(state.turn)} ·{' '}
                <b data-testid="actions-left">{realm.actions} of 3 remaining</b>
              </span>
            </div>
            <h2 className="sierra-caption">Select a Domain Action</h2>
            <nav className="sierra-actions" aria-label="Domain actions">
              {legacyActions.map(([id, label, icon]) => (
                <button
                  key={id}
                  disabled={!!reason}
                  title={reason || label}
                  aria-pressed={(inspecting && panel === id) || (id === 'hold' && mode === 'hold')}
                  onClick={() => show(id)}
                >
                  <SierraActionIcon pack={pack} index={icon} />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
            <button
              className="sierra-finish"
              title={reason || 'Review remaining actions'}
              disabled={!!reason}
              onClick={() => setMode('end')}
            >
              End season
            </button>
          </>
        )}
      </aside>
      <section className="classic-map-area" aria-label="Strategic map">
        <div className="hd-map-heading">
          <button
            className="hd-selected-name"
            aria-label="Open province window"
            disabled={!primary}
            onClick={() => show('province')}
            title="Inspect province · P"
          >
            <strong>{place.name}</strong>
            <span>
              Level {province.level} · Source {sourcePotential(scenario, selected, province.level)}{' '}
              · {scenario.realms.find((r) => r.id === province.owner)?.name}
            </span>
          </button>
          {primary && (
            <nav className="sierra-management" aria-label="Realm management">
              <button onClick={reports} aria-label="Council of advisors">
                Council &amp; Reports
              </button>
              {(
                [
                  ['military', 'Armies'],
                  ['treasury', 'Finances'],
                  ['realm', 'Realm'],
                  ['chronicle', 'Chronicle'],
                ] as const
              ).map(([id, label]) => (
                <button key={id} onClick={() => show(id)} aria-pressed={inspecting && id === panel}>
                  {label}
                </button>
              ))}
            </nav>
          )}
        </div>
        <LegacyMap
          state={state}
          scenario={scenario}
          pack={pack}
          settings={settings}
          selected={selected}
          overlay={overlay}
          observeOnly={observeOnly}
          blocked={showWindow || councilOpen || !!mode || (!!reason && !maintenanceMode)}
          coveredByCouncil={showCouncil}
          picking={picking}
          onSelect={select}
          onInspect={(id) => {
            select(id);
            show('province');
          }}
          onRule={(id) => {
            select(id);
            show('rule');
          }}
          onMilitary={(id) => show('military', undefined, id)}
          issue={issue}
          onMessage={setMarch}
        />
        <button
          className="classic-game-menu"
          aria-label="Open game menu"
          onClick={() => open('menu')}
        >
          Menu
        </button>
        {pending && !mode && !receipt && !observeOnly && (
          <button className="legacy-attention" onClick={respond}>
            Regency dispute · Respond
          </button>
        )}
        {picking && (
          <button className="legacy-attention" onClick={() => setPicking(false)}>
            Choose a province · Cancel
          </button>
        )}
        {showWindow && !observeOnly && (
          <Sidebar
            key={[active, panel, count, phase, receipt ? 'result' : 'draft'].join('/')}
            state={state}
            scenario={scenario}
            pack={pack}
            panel={panel}
            selected={selected}
            select={select}
            close={close}
            open={(id) => show(id, panel)}
            back={previous ? () => show(previous) : undefined}
            armyId={armyId}
            picking={picking}
            onPick={() => setPicking(true)}
            onIssue={submit}
            receipt={receipt}
            observeOnly={!controlled}
            onReact={respond}
            onReturn={() => show(panel, undefined, armyId)}
          />
        )}
      </section>
      <footer className="legacy-tools">
        <nav aria-label="Map overlays">
          {(
            [
              ['political', 192],
              ['military', 22],
              ['economic', 90],
              ['magical', 158],
            ] as const
          ).map(([o, x]) => (
            <button
              key={o}
              aria-label={'Map overlay: ' + o}
              aria-pressed={o === overlay}
              onClick={() => onOverlay(o)}
            >
              <span aria-hidden="true" style={{ backgroundPositionX: -x }} />
              {o}
            </button>
          ))}
        </nav>
        <div
          className="legacy-dispatch"
          role="status"
          key={legacyLogLength(state)}
          title={latest && legacyLine(latest, scenario, pack.eventReports)}
        >
          {march ||
            (pending
              ? 'Regency dispute · Response required'
              : primary
                ? definition.name + '’s turn'
                : 'Realm management')}
        </div>
        <nav aria-label="Game controls">
          {autoplayButton}
          <button onClick={save} aria-label="Save game" disabled={observeOnly}>
            Save
          </button>
          <button onClick={() => open('load')} aria-label="Load game" disabled={observeOnly}>
            Load
          </button>
          <button onClick={() => open('settings')} aria-label="Settings">
            Options
          </button>
          <button onClick={() => open('help')} aria-label="How to play">
            Help
          </button>
        </nav>
      </footer>
      {mode && !councilOpen && !observeOnly && (mode !== 'reaction' || pending) && (
        <LegacySeason
          key={mode + count}
          state={state}
          scenario={scenario}
          homeRealm={homeRealm}
          pack={pack}
          mode={mode}
          issue={(cmd) => {
            if (cmd.type === 'RespondDomainAction') submit(cmd, 'Response');
            else {
              close();
              issue(cmd);
            }
          }}
          onClose={() => setMode(undefined)}
        />
      )}
      {petition && !pending && !showWindow && !observeOnly && (
        <div className="petition" role="region" aria-label="Council petition">
          <div>
            <strong>
              Petition from {scenario.provinces.find((p) => p.id === petition.provinceId)?.name}
            </strong>
            <p>Grant 2 GB for +1 loyalty, or decline for −1 loyalty.</p>
          </div>
          <button
            disabled={realm.treasury < 2}
            onClick={() => issue({ type: 'ResolveEvent', choice: 'relief' })}
          >
            Grant relief · 2 GB
          </button>
          <button onClick={() => issue({ type: 'ResolveEvent', choice: 'decline' })}>
            Decline
          </button>
        </div>
      )}
      {state.outcome !== 'ongoing' && !receipt && (
        <div className="outcome" role="status">
          <h2>{state.outcome === 'victory' ? 'Your crown endures.' : 'Your reign has ended.'}</h2>
          <button onClick={() => open('new')}>Begin another reign</button>
          {state.outcome === 'victory' && scenario.policy?.strategicRules === 'pc-1997' && (
            <button onClick={() => issue({ type: 'ContinueCampaign' })}>Continue as Emperor</button>
          )}
          <button onClick={mainMenu}>Main menu</button>
        </div>
      )}
      {showCouncil && (
        <CouncilScreen
          pack={pack}
          state={state}
          scenario={scenario}
          factionIndex={
            typeof definition.original?.index === 'number' ? definition.original.index : undefined
          }
          onDone={onCouncilClose}
          onToolkit={onToolkit}
        />
      )}
    </div>
  );
}
