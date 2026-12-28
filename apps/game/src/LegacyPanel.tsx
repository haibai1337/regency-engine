import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  commandCost,
  dmControls,
  type Campaign,
  type Command,
  type Scenario,
} from '../../../packages/core';
import type { OriginalAssets } from './original-assets';
import { DiplomacyShield15 } from './DiplomacyShield15';
import { SierraChoiceList15, type SierraChoice15 } from './SierraChoiceList15';
import './legacy-panels.css';

export interface LegacyPanelProps {
  pack: OriginalAssets;
  state: Campaign;
  scenario: Scenario;
  selected: string;
  select: (id: string) => void;
  action: string;
  onDraft: (command: Command | undefined, label: string, commitment?: string) => void;
}

// Quotes and confirmation belong to the shared frame. A changed target must invalidate
// its previous quote before the next paint, even if the new choice has no legal order.
export function useDraft(
  onDraft: LegacyPanelProps['onDraft'],
  command: Command | undefined,
  label: string,
  commitment?: string,
) {
  const previous = useRef('');
  useLayoutEffect(() => {
    const key = JSON.stringify([command, label, commitment]);
    if (previous.current === key) return;
    previous.current = key;
    onDraft(command, label, commitment);
  });
}

export function NoOrder({
  onDraft,
  reason,
}: {
  onDraft: LegacyPanelProps['onDraft'];
  reason: string;
}) {
  useDraft(onDraft, undefined, reason);
  return <p className="legacy-reason">{reason}</p>;
}

// An unrelated province at window opening can fall back to a useful base. Explicit
// map picks stay visible, including a pick with no right to issue this order.
export function useOrigin(selected: string, eligible: string[]) {
  const [initial, setInitial] = useState<string | undefined>(selected);
  if (initial !== undefined && selected !== initial) setInitial(undefined);
  return selected !== initial || eligible.includes(selected) ? selected : eligible[0];
}

export function provinceName(scenario: Scenario, id?: string) {
  return scenario.provinces.find((p) => p.id === id)?.name ?? 'Unknown province';
}

export function domainName(scenario: Scenario, id?: string) {
  return scenario.realms.find((r) => r.id === id)?.name ?? 'Independent';
}

/** Reset the optional bid when either endpoint changes. Reserve the order's base RP first. */
export function useBid(state: Campaign, scenario: Scenario, command?: Command) {
  const key = JSON.stringify(command);
  const [offer, setOffer] = useState({ key, value: 0 });
  if (offer.key !== key) setOffer({ key, value: 0 });
  const base = command ? commandCost(state, scenario, command).regency : 0;
  const available = state.realms.find((r) => r.id === state.playerRealm)!.regency;
  const max = dmControls(state, state.playerRealm)
    ? 10000
    : Math.max(0, Math.min(10000, available - base));
  return {
    max,
    value: offer.key === key ? Math.min(offer.value, max) : 0,
    onChange: (value: number) => setOffer({ key, value }),
  };
}

type Endpoint = {
  label: string;
  choices: SierraChoice15[];
  value?: string;
  onChange: (id: string) => void;
};

/** Reuse the two Sierra endpoint lists, including bounded pages and keyboard search. */
export function LinkedChoices({ from, to }: { from: Endpoint; to: Endpoint }) {
  return (
    <div className="sierra-linked-lists legacy-connections">
      <SierraChoiceList15
        {...from}
        value={from.value ?? ''}
        pageSize={3}
        empty="No eligible origin"
      />
      <SierraChoiceList15
        key={from.value}
        {...to}
        value={to.value ?? ''}
        pageSize={3}
        empty="No eligible destination"
      />
    </div>
  );
}

export function LegacyPick({
  label,
  aria = label,
  items,
  value,
  onChange,
  empty = 'None available',
}: {
  label: string;
  aria?: string;
  items: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
  empty?: string;
}) {
  const [filter, setFilter] = useState('');
  const labelId = useId();
  const search = items.length > 12;
  const needle = search ? filter.trim().toLowerCase() : '';
  const shown = items.filter((item) => item.name.toLowerCase().includes(needle));
  const current = items.find((item) => item.id === value);
  return (
    <div className="legacy-pick">
      <label>
        <span id={labelId}>{label}</span>
        <select
          aria-label={aria}
          value={value}
          title={current?.name}
          disabled={!items.length}
          onChange={(event) => {
            setFilter('');
            onChange(event.target.value);
          }}
        >
          {!current && (
            <option value={value} disabled>
              {empty}
            </option>
          )}
          {current && !shown.includes(current) && (
            <option value={value}>{current.name} · current</option>
          )}
          {shown.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          {!!items.length && !shown.length && <option disabled>No matches</option>}
        </select>
      </label>
      {search && (
        <input
          type="search"
          aria-label="Filter choices"
          aria-describedby={labelId}
          placeholder={shown.length ? 'Find…' : 'No match'}
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        />
      )}
    </div>
  );
}

export function RealmChoice({
  pack,
  scenario,
  label,
  items,
  value,
  onChange,
}: Pick<LegacyPanelProps, 'pack' | 'scenario'> & {
  label: string;
  items: { id: string; name: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const index = scenario.realms.find((r) => r.id === value)?.original?.index;
  return (
    <div className="legacy-foreign">
      <DiplomacyShield15 pack={pack} index={typeof index === 'number' ? index : undefined} />
      <LegacyPick label={label} items={items} value={value} onChange={onChange} />
    </div>
  );
}

export function Quantity({
  label,
  aria = label,
  value,
  onChange,
  min = 0,
  max = 10000,
}: {
  label: string;
  aria?: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <label className="legacy-quantity">
      <span>{label}</span>
      <input
        type="number"
        aria-label={aria}
        min={min}
        max={max}
        value={value}
        onFocus={(event) => event.target.select()}
        onChange={(event) =>
          onChange(Math.max(min, Math.min(max, Math.trunc(Number(event.target.value) || 0))))
        }
      />
    </label>
  );
}

export function LegacyTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: [T, string][];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="legacy-tabs">
      {tabs.map(([id, name]) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
