import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  campaignCharacter,
  legacyLogLength,
  sourcePotential,
  stackCharacters,
  strategicArmy,
  strategicStacks,
  type Army,
  type Campaign,
  type Command,
  type Scenario,
} from '../../../packages/core';
import type { MapOverlay } from '../../../packages/rendering/types';
import { legacyMarch } from './legacy-march';
import { MapPanel, ProvinceFortifications } from './MapPanel';
import { Modal } from './Modal';
import { provinceName15, realmName15 } from './sierra-navigation15';
import type { OriginalAssets } from './original-assets';
import type { Settings } from './storage';
import './legacy-map.css';

interface LegacyMapProps {
  state: Campaign;
  scenario: Scenario;
  selected: string;
  overlay: MapOverlay;
  pack: OriginalAssets;
  settings: Settings;
  blocked: boolean;
  coveredByCouncil: boolean;
  picking: boolean;
  observeOnly?: boolean;
  onSelect: (id: string) => void;
  onRule: (id: string) => void;
  onInspect: (id: string) => void;
  onMilitary?: (armyId?: string) => void;
  onMessage: (message: string) => void;
  issue: (command: Command) => void;
}

function armyRoster(army: Army, scenario: Scenario, state: Campaign) {
  const counts = new Map<string, number>();
  for (const unit of army.units) counts.set(unit.type, (counts.get(unit.type) ?? 0) + 1);
  return [
    ...stackCharacters(state, army).map(
      (c) =>
        (c.regentId && campaignCharacter(scenario, c.regentId, state)?.name) ||
        c.role ||
        'Character',
    ),
    ...Array.from(
      counts,
      ([type, n]) =>
        (n > 1 ? n + ' × ' : '') + (scenario.units.find((u) => u.id === type)?.name ?? 'Unit'),
    ),
  ].join(' · ');
}

interface MapChoice {
  province: string;
  army?: string;
  review?: string;
  error?: string;
  history: Campaign['history'];
  realm: string;
}

function modalOpen() {
  return !!document.querySelector('dialog[open], .in-game-menu');
}

/** Only the renderer handles pan, pointer capture, marker cycling and province hit tests. */
export function LegacyMap({
  state,
  scenario,
  selected,
  overlay,
  pack,
  settings,
  blocked,
  coveredByCouncil,
  picking,
  observeOnly,
  onSelect,
  onRule,
  onInspect,
  onMilitary,
  onMessage,
  issue,
}: LegacyMapProps) {
  const [labels, setLabels] = useState(settings.labels);
  const [units, setUnits] = useState(true);
  const [holdings, setHoldings] = useState<boolean>();
  const [choice, setChoice] = useState<MapChoice>();
  const issued = useRef<{
    history: Campaign['history'];
    log: number;
    realm: string;
    army: string;
    from: string;
    destination: string;
    price: string;
  } | null>(null);
  useEffect(() => setLabels(settings.labels), [settings.labels]);
  const available =
    !blocked &&
    !picking &&
    !observeOnly &&
    !state.pendingDomainAction &&
    state.outcome === 'ongoing' &&
    state.seasonFlow?.phase === 'actions';
  const menu =
    available &&
    choice?.province === selected &&
    choice.realm === state.playerRealm &&
    choice.history === state.history
      ? choice
      : undefined;
  const march = useMemo(
    () => (menu?.army ? legacyMarch(state, scenario, menu.army) : undefined),
    [menu?.army, state, scenario],
  );
  const name = (id: string) => provinceName15(scenario, id);
  const select = (province: string, army?: string) => {
    onSelect(province);
    setChoice({ province, army, history: state.history, realm: state.playerRealm });
  };
  const close = () => setChoice(undefined);

  // Use only records appended by this order. A lost battle may leave the army
  // at its origin, elsewhere, or absent, so never assume it reached its target.
  useEffect(() => {
    const sent = issued.current;
    if (!sent || sent.history === state.history) {
      if (choice && !menu) close();
      return;
    }
    issued.current = null;
    close();
    const outcome = state.log
      .slice(Math.max(0, sent.log - (state.recentHistory?.log ?? 0)))
      .find(
        (entry) =>
          entry.realmId === sent.realm &&
          entry.data.province === sent.destination &&
          ['army.moved', 'battle.won', 'battle.lost'].includes(entry.code),
      );
    if (!outcome) return;
    const army = strategicArmy(state, sent.army);
    const result =
      outcome.code === 'battle.won'
        ? 'Victory'
        : outcome.code === 'battle.lost'
          ? 'Defeat'
          : 'March';
    const position = !army
      ? ' · Army lost'
      : army.provinceId !== sent.destination
        ? ' · Retreated to ' + name(army.provinceId)
        : '';
    onMessage(
      `${result} · ${name(sent.from)} → ${name(sent.destination)} · ${sent.price}${position}`,
    );
    if (available && army && sent.realm === state.playerRealm) select(army.provinceId, army.id);
  }, [state, available, choice, menu]);

  // Keep the listener installed across BattleCard open/close. The native dialog
  // owns its Escape, then the very next key belongs to the underlying roster.
  useLayoutEffect(() => {
    if (!menu || menu.review) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || modalOpen()) return;
      event.preventDefault();
      close();
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, [menu]);

  function order(destination: string, confirm = false) {
    if (!menu || !march || (!confirm && modalOpen()) || issued.current || !available) return;
    const quote = march.quotes.get(destination);
    if (!quote || !march.targets.includes(destination)) return;
    if (quote.warnings.length && !(confirm && menu.review === destination)) {
      setChoice({ ...menu, review: destination, error: undefined });
      return;
    }
    issued.current = {
      army: march.army.id,
      from: march.army.provinceId,
      destination,
      price: quote.price,
      history: state.history,
      log: legacyLogLength(state),
      realm: state.playerRealm,
    };
    const accepted: unknown = issue({ type: 'MoveArmy', armyId: march.army.id, destination });
    if (accepted === false) issued.current = null;
  }

  function selectProvince(id: string, site = false) {
    if (modalOpen() || issued.current) return;
    if (picking || state.seasonFlow?.phase === 'maintenance') return onSelect(id);
    if (!available) return;
    const quote = !site && march?.quotes.get(id);
    if (menu && quote) {
      if (quote.problem) setChoice({ ...menu, error: name(id) + ' · ' + quote.problem });
      else order(id);
      return;
    }
    select(id);
  }
  function selectArmy(id: string) {
    const army = strategicArmy(state, id);
    if (!army || modalOpen() || issued.current) return;
    if (picking || state.seasonFlow?.phase === 'maintenance') return onSelect(army.provinceId);
    if (!available) return;
    if (army.id === menu?.army) return close();
    setUnits(true);
    select(army.provinceId, army.id);
  }

  const province = menu && !march && state.provinces.find((p) => p.id === selected);
  const armies = province ? strategicStacks(state).filter((a) => a.provinceId === selected) : [];
  const review = menu?.review && march?.quotes.get(menu.review);
  const showHoldings = holdings ?? (overlay === 'economic' || overlay === 'magical');
  return (
    <MapPanel
      state={state}
      coveredByCouncil={coveredByCouncil}
      scenario={scenario}
      original={pack}
      selected={selected}
      overlay={overlay}
      labels={labels}
      showUnits={units}
      showHoldings={holdings}
      observeOnly={observeOnly}
      onSelect={selectProvince}
      onArmy={selectArmy}
      selectedStack={march?.army.id ?? ''}
      hideTooltip={(blocked && !picking) || !!review}
      mapControls={
        <>
          <button aria-pressed={labels} onClick={() => setLabels(!labels)}>
            Names
          </button>
          <button
            aria-pressed={units}
            onClick={() => {
              setUnits(!units);
              close();
            }}
          >
            Fighting Units
          </button>
          <button aria-pressed={showHoldings} onClick={() => setHoldings(!showHoldings)}>
            Holdings
          </button>
        </>
      }
      stackMenu={
        march && {
          march,
          error: menu?.error ?? '',
          onNext: selectArmy,
          onClose: close,
          onOrders: !march.readOnly && onMilitary ? () => onMilitary(march.army.id) : undefined,
          destinations: !!march.targets.length && (
            <div className="legacy-march-prices" aria-label="March destinations">
              {march.targets.map((id) => {
                const quote = march.quotes.get(id)!;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={(event) => {
                      if (event.detail < 2) order(id);
                    }}
                    title={quote.warnings.join(' ') || 'March without spending a domain action'}
                  >
                    <span>{id === march.army.provinceId ? 'Local encounter' : name(id)}</span>
                    <b>
                      {quote.price}
                      {!!quote.warnings.length && ' ›'}
                    </b>
                  </button>
                );
              })}
            </div>
          ),
        }
      }
    >
      {province && (
        <aside
          className="map-stack legacy-province-menu"
          data-testid="legacy-province-menu"
          aria-label="Province actions"
        >
          <header>
            <strong>
              {name(selected)} · {province.level}/
              {sourcePotential(scenario, selected, province.level)}
            </strong>
            <button type="button" aria-label="Close province menu" onClick={close}>
              ×
            </button>
          </header>
          <div className="legacy-province-body">
            <div>
              <span>Ruled by {realmName15(scenario, province.owner)}</span>
              {province.occupiedBy && (
                <span>Occupied by {realmName15(scenario, province.occupiedBy)}</span>
              )}
              {province.contested && <span>Contested control</span>}
              <ProvinceFortifications state={state} scenario={scenario} provinceId={selected} />
            </div>
            {!armies.length && <span>No forces stationed here</span>}
            {armies.map((army, index) => {
              const own = army.realmId === state.playerRealm;
              const realm = realmName15(scenario, army.realmId);
              return (
                <button
                  key={army.id}
                  onClick={() => selectArmy(army.id)}
                  type="button"
                  aria-label={`Select army ${index + 1} · ${realm} · ${army.units.length} units`}
                >
                  <b>
                    {realm} · {own ? 'Select' : 'Inspect'} ›
                  </b>
                  <span>{armyRoster(army, scenario, state)}</span>
                </button>
              );
            })}
          </div>
          <footer>
            <button
              onClick={() => {
                close();
                onInspect(selected);
              }}
            >
              Inspect province
            </button>
            {(province.owner === state.playerRealm ||
              state.holdings.some(
                (h) => h.provinceId === selected && !h.destroyed && h.realmId === state.playerRealm,
              )) && (
              <button
                onClick={() => {
                  close();
                  onRule(selected);
                }}
              >
                Rule
              </button>
            )}
          </footer>
        </aside>
      )}
      {menu?.review && march && review && (
        <Modal
          title="Confirm march"
          className="legacy-march-confirm"
          onClose={() => setChoice({ ...menu, review: undefined })}
        >
          <h3>
            {name(march.army.provinceId)} → {name(menu.review)}
          </h3>
          <p>{armyRoster(march.army, scenario, state)}</p>
          {review.warnings.map((text) => (
            <p key={text}>{text}</p>
          ))}
          <strong>Cost · {review.price} · No domain action</strong>
          <footer>
            <button onClick={() => setChoice({ ...menu, review: undefined })}>
              Keep army here
            </button>
            <button onClick={() => order(menu.review!, true)}>Confirm march</button>
          </footer>
        </Modal>
      )}
    </MapPanel>
  );
}
